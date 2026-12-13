import * as minecraft from "@minecraft/server";
import * as lib from "./lib";
import { CustomForm, MessageBox } from "./lib/form";
import { progress } from "./system/progress";
import { Menu } from "./system/menu";
import { MenuPage, Mode, AllowBreakBlock, AllowInteract, SettingsId } from "./constants";
import { theme } from "./system/theme";
import { PicrossGame } from "./system/picross";
import { Level, type LevelData } from "./system/level";
import { levels, testLevels } from "./registry/levels";

minecraft.world.afterEvents.worldLoad.subscribe(() => {
    async function loadGame() {
        // 读取当前进度
        progress.load();

        // ===== 加载常加载区域 =====
        const alreadyHasTickingarea = minecraft.world.getDynamicProperty("picross:alreadyHasTickingarea") as boolean | undefined;
        // 在实例化主菜单之前，需要尝试添加预加载的常加载区域，否则会报错
        if (!alreadyHasTickingarea) {
            minecraft.world.setDynamicProperty("picross:alreadyHasTickingarea", true);
            // 因为 2.4.0 的脚本没有常加载区域方法，先凑合着用命令 :)
            lib.DimensionUtils.getOverworld().runCommand("tickingarea add -64 0 -64 63 0 63 gameArea true");
            await minecraft.system.waitTicks(40);
        }

        // 加载主题
        await theme.loadAndSaveFigureArea();

        // 创建菜单
        const menu = new Menu();
        menu.start(MenuPage.ChooseLevel, Mode.Main, 1);

        // 监听一个玩家使用物品的设置
        minecraft.world.afterEvents.itemUse.subscribe(event => {
            const { itemStack, source: player } = event;
            if (itemStack.typeId !== SettingsId) return;
            if (player.name !== "YZBWDLT" && player.name !== "Andy7343")
                return minecraft.world.sendMessage("§c你没有足够的权限使用设置！");
            showSettings(player, menu);
        });

        // 检查玩家是否出界，如果出界则将玩家传送回来
        const range = new minecraft.BlockVolume(theme.range.from, theme.range.to);
        minecraft.system.runInterval(() => {
            lib.PlayerUtils.getAll().forEach(player => {
                const playerInRange = lib.EntityUtils.isInVolume(player, range);
                if (!playerInRange) {
                    player.teleport(theme.getOffsetLocation(0, 1, 22), { facingLocation: theme.getOffsetLocation(0, 1, 0) });
                    lib.PlayerUtils.notify(player, {
                        title: "§1",
                        subtitle: { translate: "subtitle.warning.playerOutOfRange" },
                        titleOptions: { fadeInDuration: 0, fadeOutDuration: 20, stayDuration: 80 },
                        sound: "mob.villager.no",
                        soundDelay: 3,
                    });
                }
            });
        }, 20);
    }
    loadGame();
});

function showSettings(player: minecraft.Player, menu: Menu) {
    const puzzle = menu.level?.game;
    const mainForm = new CustomForm(player, "开发者设置", "action");
    mainForm
        .button("破坏交互权限", () => {
            mainForm.close();
            permissionForm.show();
        })
        .button("谜题状态检查", () => {
            mainForm.close();
            puzzleForm.show();
        })
        .button("设置关卡解决状态", () => {
            mainForm.close();
            levelSolvedForm.show();
        })
        .button("打开测试关卡", () => {
            mainForm.close();
            testLevelForm.show();
        })
        .show();

    const permissionForm = new CustomForm(player, "破坏交互权限", "modal");
    const playerCanBreakBlock = player.hasTag(AllowBreakBlock);
    const playerCanInteract = player.hasTag(AllowInteract);
    permissionForm
        .toggle(
            "允许破坏方块",
            value => {
                if (value) player.addTag(AllowBreakBlock);
                else player.removeTag(AllowBreakBlock);
            },
            { default: playerCanBreakBlock },
        )
        .toggle(
            "允许交互",
            value => {
                if (value) player.addTag(AllowInteract);
                else player.removeTag(AllowInteract);
            },
            { default: playerCanInteract },
        );

    const puzzleForm = new CustomForm(player, "谜题状态检查", "action");
    if (puzzle === undefined) {
        puzzleForm.label("当前没有正在进行的关卡。");
    } else {
        let unique = false;
        let answer: boolean[][] | undefined;
        try {
            // 游戏实例上的线索是只读的，取答案时摊成一份普通定义给它
            const definition = { rowClues: [...puzzle.rowClues], columnClues: [...puzzle.columnClues] };
            unique = puzzle.hasUniqueSolution();
            if (unique) answer = PicrossGame.getAnswerFromClue(definition);
        } catch {
            unique = false;
        }

        // 实心用 ■，空格用 □，一行一个字符串
        const rows = (answer ?? []).map(row => row.map(filled => (filled ? "■" : "□")).join(""));
        puzzleForm
            .label(`是否存在唯一解：${unique ? "是" : "否"}`)
            .label(`本关的解：${answer === undefined ? "—" : `\n${rows.join("\n")}`}`);
    }

    const levelSolvedForm = new CustomForm(player, "设置关卡解决状态", "action");
    levelSolvedForm.button("主线关卡", () => {
        levelSolvedForm.close();
        showMainLevelChapters(player);
    });

    const testLevelForm = new CustomForm(player, "打开测试关卡", "action");
    for (const data of testLevels) {
        testLevelForm.button(data.name, () => {
            testLevelForm.close();
            startTestLevel(menu, data);
        });
    }
}

/** 启动一个测试关卡。关卡号使用 0，通关时不会写进正常关卡的进度。 */
function startTestLevel(menu: Menu, data: LevelData) {
    menu.level = new Level(menu, data, 0);
    lib.PlayerUtils.getAll().forEach(player => player.stopMusic());
    lib.EntityUtils.removeAll({ families: ["picross:level_button"] });
    lib.EntityUtils.removeAll({ type: "picross:page" });
}

/** 显示主线关卡的章节列表。 */
function showMainLevelChapters(player: minecraft.Player) {
    const form = new CustomForm(player, "主线关卡", "action");
    levels[Mode.Main].forEach((chapter, chapterIndex) => {
        const name = chapterIndex === 0 ? "教程关卡" : `第 ${chapterIndex} 章`;
        form.button(`${name}（${chapter.length} 关）`, () => {
            form.close();
            showChapterLevels(player, chapterIndex);
        });
    });
    form.show();
}

/** 显示某一章的关卡，并允许逐关切换通关状态。 */
function showChapterLevels(player: minecraft.Player, chapterIndex: number) {
    const chapter = levels[Mode.Main][chapterIndex];
    if (chapter === undefined) return;

    const name = chapterIndex === 0 ? "教程关卡" : `第 ${chapterIndex} 章`;
    const form = new CustomForm(player, `主线关卡 · ${name}`, "modal");
    chapter.forEach((levelData, index) => {
        const level = index + 1;
        form.toggle({ translate: levelData.name }, value => progress.setCleared(Mode.Main, chapterIndex, level, value), {
            default: progress.isCleared(Mode.Main, chapterIndex, level),
        });
    });
    form.show().then(reason => showMainLevelChapters(player));
}
