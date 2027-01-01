// *-*-*-*-*-*-* 设置 *-*-*-*-*-*-*
// 配置所有的玩家可设置项。

import { Player, world } from "@minecraft/server";
import type { MinecraftPicrossGame } from "./game";
import { AllowBreakBlock, AllowInteract, Mode, SettingsId } from "./common";
import { levels, testLevels } from "../registry/level";
import { Level, type LevelData } from "./level";
import { chooseNormalLevelMenu, mainMenu, mainMenuBeforeOpen, settingsMenu, testMenu } from "../registry/menuPage";
import { CustomForm, EntityUtils, PlayerUtils } from "../lib";

/** 代表 Minecraft Picross 2 的玩家可操作设置。该设置可显示到一个专门的设置 UI 中供普通玩家调整。 */
export class Settings {
    constructor(game: MinecraftPicrossGame) {
        this.game = game;

        this.autoCorrect = (world.getDynamicProperty("picross:autoCorrect") as boolean | undefined) ?? true;
        this.autoMark = (world.getDynamicProperty("picross:autoMark") as boolean | undefined) ?? true;
        this.splitPencilAndEraser = (world.getDynamicProperty("picross:splitPencilAndEraser") as boolean | undefined) ?? true;
        this.enableAnimation = (world.getDynamicProperty("picross:enableAnimation") as boolean | undefined) ?? true;
        this.autoShowFigure = (world.getDynamicProperty("picross:autoShowFigure") as boolean | undefined) ?? true;
    }

    /** 所属的游戏实例。 */
    readonly game: MinecraftPicrossGame;

    /** 自动纠正。
     * - 自动纠正可用于在玩家挖错方块时自动将其转化为锁定标记的格子方块，使玩家了解到自己挖错了方块。
     * - 每次挖错，都会有时间惩罚。第一次挖错惩罚 2 分钟，第二次 4 分钟，第三次 6 分钟……以此类推，10 分钟封顶。
     * - 仅在关卡有唯一解时生效。关卡多解或无解时，应提示玩家自动纠正已禁用。
     * - 开启了自动纠正后，可无需给予玩家格子方块。
     * @todo 需要做好“关卡多解或无解时，应提示玩家自动纠正已禁用。”的功能。
     * @todo 需要做好“开启了自动纠正后，可无需给予玩家格子方块。”的功能。
     */
    autoCorrect: boolean;

    /** 自动标记。
     * - 自动标记会在玩家完成了一行或一列的数字时，自动标记线索方块已完成，并将该行/该列的格子方块改为标记的格子方块。
     * - 无视正确性——只要玩家完成了该行，那么就进行标记。
     * - 如果同时开启了自动纠正，且该关卡有唯一解时，那么该行/该列的格子方块会改为锁定标记的格子方块
     * （因为可确保玩家挖开的方块一定是正确的）。
     */
    autoMark: boolean;

    /** 分离铅笔与橡皮。
     * - 若开启，开始游戏时给予的为「铅笔」和「橡皮」。更适合手机版玩家游玩。
     * - 若关闭，开始游戏时给予的为「铅笔和橡皮」。
     */
    splitPencilAndEraser: boolean;

    /** 启用动画。
     * - 影响游戏中的各种过场动画（包括主菜单间的转场、开始游戏时的动画等）。
     */
    enableAnimation: boolean;

    /** 是否自动展示图案。
     * - 若开启，则在玩家完成图案后，在擦除动画结束后会等待一段时间自动展示关卡图案。
     * - 若关闭，则在玩家完成图案后，在擦除动画结束后需要等待玩家跳跃或潜行后再展示关卡图案。
     */
    autoShowFigure: boolean;

    /** 保存当前的设置。 */
    save() {
        world.setDynamicProperties({
            "picross:autoCorrect": this.autoCorrect,
            "picross:autoMark": this.autoMark,
            "picross:splitPencilAndEraser": this.splitPencilAndEraser,
            "picross:enableAnimation": this.enableAnimation,
            "picross:autoShowFigure": this.autoShowFigure,
        });
    }
}

/** 代表 Minecraft Picross 2 的开发者可操作设置。
 * 该设置必须使用专门的设置物品启动并调整，且只有特殊玩家可更改。
 */
export class DeveloperSettings {
    constructor(game: MinecraftPicrossGame) {
        this.game = game;

        world.afterEvents.itemUse.subscribe(({ source, itemStack }) => {
            if (itemStack.typeId !== SettingsId) return;
            if (!this.validPlayers.includes(source.name)) return world.sendMessage("§c你没有足够的权限使用开发者设置！");
            if (this.game.isStableVersion) return world.sendMessage("§c你不能在稳定版打开开发者设置！");
            this.showMainUI(source);
        });
    }

    /** 所属的游戏实例。 */
    readonly game: MinecraftPicrossGame;

    /** 哪些玩家可以打开设置页面。 */
    readonly validPlayers: string[] = ["YZBWDLT", "Andy7343"];

    /** 对玩家显示开发者设置 UI。 */
    private showMainUI(player: Player) {
        const mainForm = new CustomForm(player, "开发者设置", "action");
        mainForm
            .button("破坏交互权限", () => {
                mainForm.close();
                this.setPermissionUI(player);
            })
            .button("谜题状态检查", () => {
                mainForm.close();
                this.showPuzzleStateUI(player);
            })
            .button("设置关卡解决状态", () => {
                mainForm.close();
                this.setLevelSolvedUI(player);
            })
            .button("打开测试关卡", () => {
                mainForm.close();
                this.openTestLevelUI(player);
            })
            .button("打开测试菜单", () => {
                mainForm.close();
                this.openTestMenuUI(player);
            })
            .show();
    }

    /** 显示破坏交互权限设置。 */
    private setPermissionUI(player: Player) {
        const form = new CustomForm(player, "破坏交互权限", "modal");
        form.toggle(
            "允许破坏方块",
            value => {
                if (value) player.addTag(AllowBreakBlock);
                else player.removeTag(AllowBreakBlock);
            },
            { default: player.hasTag(AllowBreakBlock) },
        )
            .toggle(
                "允许交互",
                value => {
                    if (value) player.addTag(AllowInteract);
                    else player.removeTag(AllowInteract);
                },
                { default: player.hasTag(AllowInteract) },
            )
            .show();
    }

    /** 显示谜题状态检查。 */
    private showPuzzleStateUI(player: Player) {
        const form = new CustomForm(player, "谜题状态检查", "action");
        const puzzle = this.game.menu.level?.puzzle;
        if (puzzle === undefined) {
            form.label("当前没有正在进行的关卡。");
        } else {
            const { answers, truncated } = puzzle.getAllAnswers();
            const lineSolvable = puzzle.isLineSolvable();
            const requiresGuessing = puzzle.requiresGuessing();

            let solutionSummary: string;
            if (answers.length === 0) {
                solutionSummary = truncated ? "未知（超出求解上限）" : "无解（0 个解）";
            } else if (answers.length === 1) {
                solutionSummary = truncated ? "至少 1 个解（超出求解上限，无法确认唯一）" : "唯一解（1 个解）";
            } else {
                solutionSummary = `多解（${truncated ? `至少 ${answers.length}` : answers.length} 个解）`;
            }

            let guessSummary: string;
            if (lineSolvable) guessSummary = "否（纯逻辑可解）";
            else if (requiresGuessing) guessSummary = "是（仅靠纯单行逻辑无法继续）";
            else guessSummary = "否（纯逻辑可直接判定无解）";

            form.label(`解的情况：${solutionSummary}`).label(`是否需要猜测：${guessSummary}`);

            const formatAnswer = (answer: boolean[][]) =>
                answer.map(row => row.map(filled => (filled ? "■" : "□")).join("")).join("\n");

            if (answers.length === 0) {
                form.label("本关的解：—");
            } else if (answers.length === 1) {
                form.label(`本关的解：\n${formatAnswer(answers[0]!)}`);
            } else {
                const maxDisplay = 3;
                const shown = answers.slice(0, maxDisplay);
                const blocks = shown.map((ans, index) => `解 ${index + 1}：\n${formatAnswer(ans)}`);
                const extra = answers.length > maxDisplay || truncated ? `\n（仅展示前 ${maxDisplay} 个解）` : "";
                form.label(`本关的解：\n${blocks.join("\n\n")}${extra}`);
            }
        }
        form.show();
    }

    /** 显示设置关卡解决状态。 */
    private setLevelSolvedUI(player: Player) {
        const form = new CustomForm(player, "设置关卡解决状态", "action");
        form.button("主线关卡", () => {
            form.close();
            this.showMainLevelChaptersUI(player);
        });
        form.show();
    }

    /** 显示主线关卡的章节列表。 */
    private showMainLevelChaptersUI(player: Player) {
        const form = new CustomForm(player, "主线关卡", "action");
        levels[Mode.Main].forEach((chapter, chapterIndex) => {
            const name = chapterIndex === 0 ? "教程关卡" : `第 ${chapterIndex} 章`;
            form.button(`${name}（${chapter.length} 关）`, () => {
                form.close();
                this.showChapterLevelsUI(player, chapterIndex);
            });
        });
        form.show();
    }

    /** 显示某一章的关卡，并允许逐关切换通关状态。 */
    private showChapterLevelsUI(player: Player, chapterIndex: number) {
        const chapter = levels[Mode.Main][chapterIndex];
        if (chapter === undefined) return;

        const name = chapterIndex === 0 ? "教程关卡" : `第 ${chapterIndex} 章`;
        const form = new CustomForm(player, `主线关卡 · ${name}`, "modal");
        chapter.forEach((levelData, index) => {
            const level = index + 1;
            form.toggle({ translate: levelData.name }, value => this.game.progress.setCleared(Mode.Main, chapterIndex, level, value), {
                default: this.game.progress.isCleared(Mode.Main, chapterIndex, level),
            });
        });
        form.show().then(() => this.showMainLevelChaptersUI(player));
    }

    /** 显示打开测试关卡。 */
    private openTestLevelUI(player: Player) {
        const form = new CustomForm(player, "打开测试关卡", "action");
        for (const data of testLevels) {
            form.button(data.name, () => {
                form.close();
                this.startTestLevel(data);
            });
        }
        form.show();
    }

    /** 启动一个测试关卡。关卡号使用 0，通关时不会写进正常关卡的进度。 */
    private startTestLevel(data: LevelData) {
        const menu = this.game.menu;
        menu.level = new Level(this.game, menu, data, 0);
        PlayerUtils.getAll().forEach(player => player.stopMusic());
        EntityUtils.removeAll({ families: ["picross:level_button"] });
        EntityUtils.removeAll({ type: "picross:page" });
    }

    /** 显示打开测试菜单。 */
    private openTestMenuUI(player: Player) {
        const form = new CustomForm(player, "打开测试菜单", "action");
        form.button("选关页面", () => {
            form.close();
            this.game.menu.pageManager.place(chooseNormalLevelMenu);
        })
            .button("开始前主菜单页面", () => {
                form.close();
                this.game.menu.pageManager.place(mainMenuBeforeOpen);
            })
            .button("主菜单页面", () => {
                form.close();
                this.game.menu.pageManager.place(mainMenu);
            })
            .button("设置页面", () => {
                form.close();
                this.game.menu.pageManager.place(settingsMenu);
            })
            .button("测试菜单", () => {
                form.close();
                this.game.menu.pageManager.place(testMenu);
            });
        form.show();
    }
}
