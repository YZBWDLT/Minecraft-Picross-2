// *-*-*-*-*-*-* 关卡 *-*-*-*-*-*-*
// 游戏关卡本身的定义：关卡流程（开场、结束、退场）与进度。面板操作交给 Board。

import * as minecraft from "@minecraft/server";
import * as lib from "../lib";
import * as common from "./common";
import * as picross from "./picross";
import type { Menu } from "./menu";
import { Board } from "./board";
import type { MinecraftPicrossGame } from "./game";

/** 代表一个关卡的数据。 */
export interface LevelData extends picross.PuzzleDefinition, picross.GameOptions {
    /** 在最后谜题完成时展示的名称，应指定为语言文件中的键名。 */
    name: string;

    /** 游戏结束后展示的图案的结构。 */
    figureStructureId?: string;
}

/** 代表一个普通关卡。 */
export class Level {
    constructor(game: MinecraftPicrossGame, menu: Menu, data: LevelData, level: number) {
        // 终止所有时间线和事件
        lib.gameSystem.unsubscribeAllTimelines();
        lib.gameSystem.unsubscribeAllEvents();

        this.game = game;
        this.menu = menu;
        this.puzzle = new picross.PicrossGame(data, data);
        this.board = new Board(game, this.puzzle);
        this.board.onChanged = () => {
            if (this.puzzle.isSolved()) this.finish();
        };
        this.board.onMistake = () => this.onMistake();
        this.figureStructureId = data.figureStructureId;
        this.name = data.name;
        this.level = level;
        this.activate();
        this.start();
    }

    /** 所属的游戏实例。 */
    readonly game: MinecraftPicrossGame;

    /** 该关卡对应的选关界面。 */
    readonly menu: Menu;

    /** 代表本关使用的数织实例。 */
    readonly puzzle: picross.PicrossGame;

    /** 本关的面板。 */
    readonly board: Board;

    /** 通关后展示的图案结构 ID。 */
    readonly figureStructureId: string | undefined;

    /** 本关的名称，应指定为语言文件键名。 */
    readonly name: string | undefined;

    /** 本关的关卡编号。 */
    readonly level: number;

    /** 清空上一阶段的时间线与事件，重新挂上本关卡需要的监听。 */
    activate() {
        // ===== 玩家使用物品检测 =====
        // 阻止玩家使用除规定外的物品，不阻止开发者
        lib.gameSystem.subscribeEvent("playerUseItemTest", minecraft.world.beforeEvents.itemUse, event => {
            const { source: player, itemStack } = event;
            event.cancel = !player.hasTag(common.AllowInteract);
            if (common.AllowedItems.includes(itemStack.typeId)) event.cancel = false;

            // 玩家使用退出物品时
            if (itemStack.typeId === common.QuitLevelId) {
                minecraft.system.run(() => this.exit(player));
            }

            // 玩家使用正确性检查物品时
            if (itemStack.typeId === common.CheckAnswerId) {
                minecraft.system.run(() => this.checkAnswer(player));
            }

            // 玩家使用保存面板物品时
            if (itemStack.typeId === common.SaveLevelId) {
                minecraft.system.run(() => this.saveBoard(player));
            }

            // 玩家使用加载面板物品时
            if (itemStack.typeId === common.LoadLevelId) {
                minecraft.system.run(() => this.loadBoard(player));
            }
        });
    }

    // #region - 关卡基础操作

    /** 启动关卡。 */
    start() {
        // 播放开始动画
        this.game.animationManager.startLevelAnimation(this, {
            onBoardAppear: () => {
                const randomMusic = lib.JSUtils.number.randomInt(1, 8);
                lib.PlayerUtils.getAll().forEach(player => player.playMusic(`game_${randomMusic}`, { loop: true }));
            },
            onFinished: () => {
                // 给予玩家物品
                const lock = { itemLock: minecraft.ItemLockMode.slot };
                // 开启自动纠正且本关存在唯一解时，玩家不可能挖错格子，无需给予格子方块
                const giveCellBlock = !this.game.settings.autoCorrect || this.board.answer === undefined;
                lib.PlayerUtils.getAll().forEach(player => {
                    if (this.game.settings.splitPencilAndEraser) {
                        lib.ItemUtils.inventory.add(player, common.PencilId, lock);
                        lib.ItemUtils.inventory.add(player, common.EraserId, lock);
                    } else {
                        lib.ItemUtils.inventory.add(player, common.PencilAndEraserId, lock);
                    }
                    if (giveCellBlock) lib.ItemUtils.inventory.add(player, common.CellBlockId, lock);
                    lib.ItemUtils.inventory.add(player, common.BinocularsId, lock);

                    if (this.board.answer !== undefined) lib.ItemUtils.inventory.set(player, 4, common.CheckAnswerId, lock);
                    lib.ItemUtils.inventory.set(player, 6, common.SaveLevelId, lock);
                    lib.ItemUtils.inventory.set(player, 7, common.LoadLevelId, lock);
                    lib.ItemUtils.inventory.set(player, 8, common.QuitLevelId, lock);
                });
                this.board.setGrid();
                this.board.syncOverviewCameras();
                this.board.autoMarkAllSatisfied(); // 游戏开始后，先尝试做一次全局的扫描，进行自动标记
                this.startTimer();
            },
        });
    }

    /** 关卡是否已结束。 */
    private finished = false;

    /** 超过 60 分钟超时，通关时不展示图案并进入超时演出。 */
    skipFigure = false;

    /** 结束关卡。 */
    finish() {
        if (this.finished) return;
        this.finished = true;

        // 停止计时
        lib.gameSystem.unsubscribeTimeline("levelTimer");

        // 禁止玩家操作面板并清除望远镜俯视镜头
        this.board.operable = false;
        this.board.clearOverviewCameras();

        // 超过 60 分钟：不记录通关，并且通关动画不展示图案
        if (this.elapsedSeconds > 60 * 60) this.skipFigure = true;
        else this.game.progress.markCleared(this.menu.mode, this.menu.chapter, this.level);

        // 撤销辅助网格
        this.board.removeGrid();

        // 移除玩家的所有物品
        lib.PlayerUtils.getAll().forEach(player => player.runCommand("clear @s"));

        // 播放结束音乐和动画
        this.game.animationManager.finishLevelAnimation(this, {
            onFinished: () => this.exit(),
        });
    }

    /** 等待退出的时间，玩家必须在 5 秒内二次确认进行退出，单位：秒。 */
    private waitingExit = 0;

    /** 退场流程是否已经启动。 */
    private exiting = false;

    /** 离开关卡并播放退场动画。
     * @param exitingPlayer 申请退出的玩家。
     */
    exit(exitingPlayer?: minecraft.Player) {
        // 如果已进入退出程序，终止运行
        if (this.exiting) return;
        // 如果玩家首次进行退出程序，开始 5 秒计时，提示玩家并终止运行
        if (exitingPlayer && this.waitingExit === 0) {
            lib.PlayerUtils.notify(exitingPlayer, {
                message: { translate: "chat.quit.confirm" },
                sound: "random.orb",
            });
            lib.gameSystem.subscribeTimeline("quitLevelCountdown", () => {
                this.waitingExit++;
                if (this.waitingExit >= 100) {
                    this.waitingExit = 0;
                    return false;
                }
            });
            return;
        }

        // 设置为正在退出
        this.exiting = true;

        // 终止所有时间线和事件，重新挂上菜单的监听
        this.menu.activate();

        // 禁止玩家操作面板并清除望远镜俯视镜头
        this.board.operable = false;
        this.board.clearOverviewCameras();

        // 撤销辅助网格
        this.board.removeGrid();

        // 播放结束动画，并在播放结束之后返回菜单
        this.game.animationManager.exitLevelAnimation(this, {
            onSceneLoaded: () => {
                lib.PlayerUtils.getAll().forEach(player => player.runCommand("clear @s"));
            },
            onFadeOut: () => {
                const { mode, chapter } = this.menu;
                // 退出或通关后回到菜单时，默认选中刚才这一关
                this.menu.start(mode, chapter, this.level);
            },
        });
    }

    // #endregion
    // #region - 计时与自动纠正

    /** 已用时间（秒），包含挖错罚时。 */
    private elapsedSeconds = 0;

    /** 已挖错的次数。 */
    private mistakeCount = 0;

    /** 在动作栏显示本关编号与用时。 */
    private showTimer() {
        const minutes = Math.floor(this.elapsedSeconds / 60)
            .toString()
            .padStart(2, "0");
        const seconds = (this.elapsedSeconds % 60).toString().padStart(2, "0");
        const message = `${this.menu.chapter}-${this.level} | ${minutes}:${seconds}`;
        lib.PlayerUtils.getAll().forEach(player => player.onScreenDisplay.setActionBar(message));
    }

    /** 启动计时器。 */
    private startTimer() {
        lib.gameSystem.unsubscribeTimeline("levelTimer");
        this.showTimer();
        lib.gameSystem.subscribeTimeline(
            "levelTimer",
            () => {
                this.elapsedSeconds++;
                this.showTimer();
            },
            20,
        );
    }

    /** 挖错格子：按次数累计罚时，并返回本次加时的分钟数。 */
    private onMistake(): number {
        this.mistakeCount++;
        const penaltyMinutes = Math.min(this.mistakeCount * 2, 10);
        this.elapsedSeconds += penaltyMinutes * 60;
        this.showTimer();
        return penaltyMinutes;
    }

    /** 等待二次确认正确性检查的已过游戏刻数，玩家必须在 5 秒内再次确认。 */
    private waitingCheckAnswer = 0;

    /** 执行一次正确性检查（需 5 秒内二次确认），加时 3 分钟并反馈结果。 */
    private checkAnswer(player: minecraft.Player) {
        if (!this.board.operable || this.board.answer === undefined) return;

        // 首次使用：提示并开启 5 秒二次确认窗口
        if (this.waitingCheckAnswer === 0) {
            lib.PlayerUtils.notify(player, {
                message: { translate: "chat.checkAnswer.confirm" },
                sound: "random.orb",
            });
            lib.gameSystem.subscribeTimeline("checkAnswerCountdown", () => {
                this.waitingCheckAnswer++;
                if (this.waitingCheckAnswer >= 100) {
                    this.waitingCheckAnswer = 0;
                    return false;
                }
            });
            return;
        }

        // 二次确认：立刻清除倒计时、加时 3 分钟并检查当前面板正确性
        lib.gameSystem.unsubscribeTimeline("checkAnswerCountdown");
        this.waitingCheckAnswer = 0;

        this.elapsedSeconds += 3 * 60;
        this.showTimer();

        if (this.board.checkAndLockMarks()) {
            lib.PlayerUtils.broadcast({
                message: { translate: "chat.checkAnswer.correct" },
                sound: "random.levelup",
            });
        } else {
            lib.PlayerUtils.broadcast({
                message: { translate: "chat.checkAnswer.wrong" },
                sound: "mob.villager.no",
            });
        }
    }

    // #endregion

    /** 等待二次确认保存面板的已过游戏刻数。 */
    private waitingSaveBoard = 0;

    /** 等待二次确认加载面板的已过游戏刻数。 */
    private waitingLoadBoard = 0;

    /** 保存当前的面板（需 5 秒内二次确认）。 */
    saveBoard(player?: minecraft.Player) {
        if (!this.board.operable) return;

        if (player && this.waitingSaveBoard === 0) {
            lib.PlayerUtils.notify(player, {
                message: { translate: "chat.saveBoard.confirm" },
                sound: "random.orb",
            });
            lib.gameSystem.subscribeTimeline("saveBoardCountdown", () => {
                this.waitingSaveBoard++;
                if (this.waitingSaveBoard >= 100) {
                    this.waitingSaveBoard = 0;
                    return false;
                }
            });
            return;
        }

        lib.gameSystem.unsubscribeTimeline("saveBoardCountdown");
        this.waitingSaveBoard = 0;

        this.board.saveSnapshot();
        lib.PlayerUtils.broadcast({
            message: { translate: "chat.saveBoard.success" },
            sound: "block.cartography_table.use",
        });
    }

    /** 加载已保存的面板（需 5 秒内二次确认；保留场上绿叉，不回滚计时与挖错次数）。 */
    loadBoard(player?: minecraft.Player) {
        if (!this.board.operable) return;

        if (player) {
            // 尚未保存过快照时直接拦截，不进入二次确认
            if (this.board.savedSnapshot === undefined) {
                lib.PlayerUtils.notify(player, {
                    message: { translate: "chat.loadBoard.noSave" },
                    sound: "mob.villager.no",
                });
                return;
            }

            if (this.waitingLoadBoard === 0) {
                lib.PlayerUtils.notify(player, {
                    message: { translate: "chat.loadBoard.confirm" },
                    sound: "random.orb",
                });
                lib.gameSystem.subscribeTimeline("loadBoardCountdown", () => {
                    this.waitingLoadBoard++;
                    if (this.waitingLoadBoard >= 100) {
                        this.waitingLoadBoard = 0;
                        return false;
                    }
                });
                return;
            }
        }

        lib.gameSystem.unsubscribeTimeline("loadBoardCountdown");
        this.waitingLoadBoard = 0;

        if (!this.board.loadSnapshot()) {
            if (player) {
                lib.PlayerUtils.notify(player, {
                    message: { translate: "chat.loadBoard.noSave" },
                    sound: "mob.villager.no",
                });
            }
            return;
        }

        lib.PlayerUtils.broadcast({
            message: { translate: "chat.loadBoard.success" },
            sound: "random.levelup",
            soundOptions: { pitch: 1.5 },
        });
    }
}
