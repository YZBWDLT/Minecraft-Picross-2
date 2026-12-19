// *-*-*-*-*-*-* 游戏核心 *-*-*-*-*-*-*
// 控制游戏的主体结构的运行。所有 Minecraft Picross 2 的变量都可以在游戏核心中找到。

import * as minecraft from "@minecraft/server";
import * as lib from "../lib";
import { Progress } from "./progress";
import { ThemeManager } from "./theme";
import { AllowBreakBlock, AllowInteract, Mode, SettingsId } from "./common";
import { Menu } from "./menu";
import { PicrossGame } from "./picross";
import { levels, testLevels } from "../registry/level";
import { Level, type LevelData } from "./level";
import { chooseNormalLevelMenu, mainMenu, mainMenuBeforeOpen, testMenu } from "../registry/menuPage";

// #region 临时代码

/** 代表一个 Minecraft Picross 2 的游戏核心，管理游戏内的所有事宜。 */
export class MinecraftPicrossGame {
    constructor() {
        this.progress = new Progress(this);
        this.themeManager = new ThemeManager(this);
        this.menu = new Menu(this);
        this.loadGame();
    }

    // #region - 版本管理

    /** 版本号。 */
    readonly version: string = "2.0 - Snapshot 3";

    /** 是否为稳定版本。 */
    readonly isStableVersion: boolean = false;

    // #endregion
    // #region - 游戏变量

    /** 代表一个主题管理器，用于管理所有的主题。 */
    readonly themeManager: ThemeManager;

    /** 当前游戏的进度。 */
    readonly progress: Progress;

    /** 当前游戏使用的主菜单。 */
    readonly menu: Menu;

    // #endregion
    // #region - 设置变量

    /** 是否开启了自动纠正。 */
    autoCorrectEnabled: boolean = true;

    // #endregion
    // #region - 启动游戏

    /** 启动游戏。 */
    async loadGame() {
        // 读取已保存的自动纠正设置
        const autoCorrect = minecraft.world.getDynamicProperty("picross:autoCorrectEnabled") as boolean | undefined;
        if (autoCorrect !== undefined) this.autoCorrectEnabled = autoCorrect;

        // 在实例化主菜单之前，需要尝试添加预加载的常加载区域，否则会报错
        const alreadyHasTickingarea = minecraft.world.getDynamicProperty("picross:alreadyHasTickingarea") as boolean | undefined;
        if (!alreadyHasTickingarea) {
            minecraft.world.setDynamicProperty("picross:alreadyHasTickingarea", true);
            // 因为 2.4.0 的脚本没有常加载区域方法，先凑合着用命令 :)
            lib.DimensionUtils.getOverworld().runCommand("tickingarea add -64 0 -64 63 0 63 gameArea true");
            await minecraft.system.waitTicks(40);
        }

        // 加载主题
        const theme = this.themeManager.current;
        await theme.loadFull();

        // 启动菜单
        this.menu.activate();
        this.menu.pageManager.place();

        // 监听一个玩家使用物品的设置
        minecraft.world.afterEvents.itemUse.subscribe(event => {
            const { itemStack, source: player } = event;
            if (itemStack.typeId !== SettingsId) return;
            if (player.name !== "YZBWDLT" && player.name !== "Andy7343")
                return minecraft.world.sendMessage("§c你没有足够的权限使用设置！");
            showSettings(player, this);
        });

        // 检查玩家是否出界，如果出界则将玩家传送回来
        const range = new minecraft.BlockVolume(theme.range.from, theme.range.to);
        minecraft.system.runInterval(() => {
            lib.PlayerUtils.getAll().forEach(player => {
                const playerInRange = lib.EntityUtils.isInVolume(player, range);
                if (!playerInRange) {
                    player.teleport(theme.getOffsetLocation(0, 1, 22), {
                        facingLocation: theme.getOffsetLocation(0, 1, 0),
                    });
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

    // #endregion
    showSettings(player: minecraft.Player) {
        const mainForm = new lib.CustomForm(player, "设置（临时）", "modal");
        mainForm
            .toggle(
                "自动纠正",
                value => {
                    this.autoCorrectEnabled = value;
                    minecraft.world.setDynamicProperty("picross:autoCorrectEnabled", value);
                },
                { default: this.autoCorrectEnabled },
            )
            .show();
    }
}

// #endregion
// #region 临时代码

function showSettings(player: minecraft.Player, game: MinecraftPicrossGame) {
    const menu = game.menu;
    const puzzle = menu.level?.puzzle;

    const mainForm = new lib.CustomForm(player, "开发者设置", "action");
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
        .button("打开测试菜单", () => {
            mainForm.close();
            testMenuForm.show();
        })
        .show();

    const permissionForm = new lib.CustomForm(player, "破坏交互权限", "modal");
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

    const puzzleForm = new lib.CustomForm(player, "谜题状态检查", "action");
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

    const levelSolvedForm = new lib.CustomForm(player, "设置关卡解决状态", "action");
    levelSolvedForm.button("主线关卡", () => {
        levelSolvedForm.close();
        showMainLevelChapters(player, menu.game);
    });

    const testLevelForm = new lib.CustomForm(player, "打开测试关卡", "action");
    for (const data of testLevels) {
        testLevelForm.button(data.name, () => {
            testLevelForm.close();
            startTestLevel(menu, data);
        });
    }

    const testMenuForm = new lib.CustomForm(player, "打开测试菜单", "action");
    testMenuForm
        .button("选关页面", () => {
            menu.pageManager.place(chooseNormalLevelMenu);
        })
        .button("开始前主菜单页面", () => {
            menu.pageManager.place(mainMenuBeforeOpen);
        })
        .button("主菜单页面", () => {
            menu.pageManager.place(mainMenu);
        })
        .button("测试菜单", () => {
            menu.pageManager.place(testMenu);
        });
}

/** 启动一个测试关卡。关卡号使用 0，通关时不会写进正常关卡的进度。 */
function startTestLevel(menu: Menu, data: LevelData) {
    menu.level = new Level(menu.game, menu, data, 0);
    lib.PlayerUtils.getAll().forEach(player => player.stopMusic());
    lib.EntityUtils.removeAll({ families: ["picross:level_button"] });
    lib.EntityUtils.removeAll({ type: "picross:page" });
}

/** 显示主线关卡的章节列表。 */
function showMainLevelChapters(player: minecraft.Player, game: MinecraftPicrossGame) {
    const form = new lib.CustomForm(player, "主线关卡", "action");
    levels[Mode.Main].forEach((chapter, chapterIndex) => {
        const name = chapterIndex === 0 ? "教程关卡" : `第 ${chapterIndex} 章`;
        form.button(`${name}（${chapter.length} 关）`, () => {
            form.close();
            showChapterLevels(player, game, chapterIndex);
        });
    });
    form.show();
}

/** 显示某一章的关卡，并允许逐关切换通关状态。 */
function showChapterLevels(player: minecraft.Player, game: MinecraftPicrossGame, chapterIndex: number) {
    const chapter = levels[Mode.Main][chapterIndex];
    if (chapter === undefined) return;

    const name = chapterIndex === 0 ? "教程关卡" : `第 ${chapterIndex} 章`;
    const form = new lib.CustomForm(player, `主线关卡 · ${name}`, "modal");
    chapter.forEach((levelData, index) => {
        const level = index + 1;
        form.toggle({ translate: levelData.name }, value => game.progress.setCleared(Mode.Main, chapterIndex, level, value), {
            default: game.progress.isCleared(Mode.Main, chapterIndex, level),
        });
    });
    form.show().then(reason => showMainLevelChapters(player, game));
}

// #endregion
