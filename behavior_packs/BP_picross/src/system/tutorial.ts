// *-*-*-*-*-*-* 教程关卡 *-*-*-*-*-*-*
// 教程关卡的定义。
// 教程需要固定的流程和严格的限制，不能照搬 Level 的「解谜即通关」流程，因此流程层单独实现；
// 面板操作（铺盘、方块改写、玩家交互）与 Level 共用 Board。

import * as minecraft from "@minecraft/server";
import * as lib from "../lib";
import * as picross from "./picross";
import * as common from "./common";
import type { Mode } from "./common";
import type { LevelData } from "./level";
import { Board, type BoardPolicy } from "./board";
import type { Menu } from "./menu";
import type { MinecraftPicrossGame } from "./game";

/** 代表一个教程关卡的每一步。 */
export interface TutorialLevelStep {
    /** 运行到该步骤时执行的函数。 */
    run: (level: TutorialLevel) => void;

    /** 运行到下一步的延迟游戏刻数。 | 默认值：`100`
     * @remarks 只在没有指定`wait`时生效。
     */
    nextStepDelay?: number;

    /** 运行到该步骤时，必须满足以下条件时才能执行下一步。在等待期间，该函数将每游戏刻检查一次。
     * @param time 等待的游戏刻数。从`1`起计。
     * @remarks 指定了`wait`后，本步骤会一直等到它返回`true`，`nextStepDelay`不再生效。
     */
    wait?: (level: TutorialLevel, time: number) => boolean;
}

/** 代表一个教程关卡。 */
export class TutorialLevel {
    constructor(game: MinecraftPicrossGame, menu: Menu, mode: Mode, data: LevelData, steps: readonly TutorialLevelStep[]) {
        // 终止所有时间线和事件
        lib.gameSystem.unsubscribeAllTimelines();
        lib.gameSystem.unsubscribeAllEvents();

        this.game = game;
        this.menu = menu;
        this.mode = mode;
        this.steps = steps;
        this.name = data.name;
        this.figureStructureId = data.figureStructureId;
        this.puzzle = new picross.PicrossGame(data, data);
        this.board = new Board(game, this.puzzle);
        this.board.policy = this.policy;

        // 先挂监听再启动：start 里会开一条时间线，晚于 activate 才不会被它清掉
        this.activate();
        this.start();
    }

    /** 所属的游戏实例。 */
    readonly game: MinecraftPicrossGame;

    /** 该教程对应的选关界面。 */
    readonly menu: Menu;

    /** 该教程所属的模式。 */
    readonly mode: Mode;

    /** 教程关卡的全部步骤。 */
    readonly steps: readonly TutorialLevelStep[];

    /** 代表本关使用的数织实例。 */
    readonly puzzle: picross.PicrossGame;

    /** 本关的面板。 */
    readonly board: Board;

    /** 本关的名称，应指定为语言文件键名。 */
    readonly name: string | undefined;

    /** 通关后展示的图案结构 ID。 */
    readonly figureStructureId: string | undefined;

    // #region - 步骤限制

    /** 玩家可以标记何位置的格子方块。每一步开始时都会被重置为空数组。设置为`true`时代表可以任意标记格子方块。 */
    canMarkCells: picross.CellPos[] | true = [];

    /** 玩家可以在何位置用格子方块复原。每一步开始时都会被重置为空数组。设置为`true`时代表可以任意复原。 */
    canPlaceCells: picross.CellPos[] | true = [];

    /** 玩家可以破坏何位置的格子方块。每一步开始时都会被重置为空数组。设置为`true`时代表可以任意破坏格子方块。 */
    canBreakCells: picross.CellPos[] | true = [];

    /** 玩家可以标记哪行线索方块。每一步开始时都会被重置为空数组。设置为`true`时代表可以任意标记线索方块。 */
    canMarkRowClues: number[] | true = [];

    /** 玩家可以标记哪列线索方块。每一步开始时都会被重置为空数组。设置为`true`时代表可以任意标记线索方块。 */
    canMarkColumnClues: number[] | true = [];

    /** 交给面板使用的规则。 */
    private readonly policy: BoardPolicy = {
        canBreakCell: pos => this.allows(this.canBreakCells, pos),
        canPlaceCell: pos => this.allows(this.canPlaceCells, pos),
        canMarkCell: pos => this.allows(this.canMarkCells, pos),
        canMarkClue: (type, index) => this.allowsIndex(type === "row" ? this.canMarkRowClues : this.canMarkColumnClues, index),
    };

    /** 白名单里是否包含这个格子。 */
    private allows(list: picross.CellPos[] | true, pos: picross.CellPos): boolean {
        if (list === true) return true;
        return list.some(item => item.row === pos.row && item.column === pos.column);
    }

    /** 白名单里是否包含这个行号或列号。 */
    private allowsIndex(list: number[] | true, index: number): boolean {
        return list === true || list.includes(index);
    }

    /** 恢复默认的限制：除了道具本身，什么都不能做。 */
    private resetLimits() {
        this.canBreakCells = [];
        this.canPlaceCells = [];
        this.canMarkCells = [];
        this.canMarkRowClues = [];
        this.canMarkColumnClues = [];
    }

    // #endregion
    // #region - 教程流程

    /** 当前运行到的步骤。 */
    private currentStep = 0;

    /** 当前步骤已经等待的游戏刻数。 */
    private stepTime = 0;

    /** 清空上一阶段的时间线与事件，重新挂上教程需要的监听。 */
    activate() {
        // ===== 玩家使用物品检测 =====
        lib.gameSystem.subscribeEvent("playerUseItemTest", minecraft.world.beforeEvents.itemUse, event => {
            const { source: player, itemStack } = event;
            event.cancel = !player.hasTag(common.AllowInteract);
            if (common.AllowedItems.includes(itemStack.typeId)) event.cancel = false;

            // 玩家使用退出物品时
            if (itemStack.typeId === common.QuitLevelId) {
                minecraft.system.run(() => this.exit(player));
            }
        });
    }

    /** 立刻开始教程的第 1 步，然后按照 steps 依次运行。 */
    start() {
        this.game.animationManager.startLevelAnimation(this, {
            onBoardAppear: () => {
                lib.PlayerUtils.getAll().forEach(player => player.playMusic("tutorial", { loop: true }));
            },
            onFinished: () => {
                // 给予玩家道具，并放上辅助网格
                const lock = { itemLock: minecraft.ItemLockMode.slot };
                lib.PlayerUtils.getAll().forEach(player => {
                    if (this.game.settings.splitPencilAndEraser) {
                        lib.ItemUtils.inventory.set(player, 0, common.PencilId, lock);
                        lib.ItemUtils.inventory.set(player, 1, common.EraserId, lock);
                        lib.ItemUtils.inventory.set(player, 2, common.CellBlockId, lock);
                    } else {
                        lib.ItemUtils.inventory.set(player, 0, common.PencilAndEraserId, lock);
                        lib.ItemUtils.inventory.set(player, 1, common.CellBlockId, lock);
                    }
                    lib.ItemUtils.inventory.set(player, 8, common.QuitLevelId, lock);
                });
                this.board.setGrid();

                // 面板已经就绪，开始第 1 步
                this.runStep();
            },
        });
    }

    /** 运行当前步骤，并驱动它进入下一步。 */
    private runStep() {
        const step = this.steps[this.currentStep];
        if (step === undefined) return;

        this.stepTime = 0;

        // 时间线先挂上、再执行 run：run 里如果直接退场（最后一步），会把这条时间线一起清掉
        lib.gameSystem.unsubscribeTimeline("tutorialStep");
        lib.gameSystem.subscribeTimeline("tutorialStep", () => {
            this.stepTime++;

            // 有 wait 的步骤必须等到它满足，绝不会自动跳过
            if (step.wait !== undefined) {
                let done: boolean;
                try {
                    done = step.wait(this, this.stepTime);
                } catch (cause) {
                    minecraft.world.sendMessage(`§c教程第 ${this.currentStep + 1} 步出错：${cause}`);
                    return false;
                }
                if (!done) return;
                this.advance();
                return;
            }

            // 没有 wait 的步骤，等待 nextStepDelay 后自动进入下一步
            if (this.stepTime >= (step.nextStepDelay ?? 100)) this.advance();
        });

        step.run(this);
    }

    /** 进入下一步。 */
    private advance() {
        lib.gameSystem.unsubscribeTimeline("tutorialStep");
        this.nextStep();
        this.runStep();
    }

    /** 跳转到下一步，并重置上一步的限制。 */
    private nextStep() {
        this.resetLimits();
        this.currentStep++;
    }

    /** 通关动画是否已播放完毕（供教程步骤同步推进）。 */
    finishAnimationDone = false;

    /** 播放通关动画。 */
    finish() {
        this.finishAnimationDone = false;
        this.board.operable = false;
        this.board.removeGrid();
        this.game.animationManager.finishLevelAnimation(this, {
            onFinished: () => {
                this.finishAnimationDone = true;
            },
        });
    }

    /** 退场流程是否已经启动。 */
    private exiting = false;

    /** 等待退出的时间，玩家必须在 5 秒内二次确认进行退出，单位：秒。 */
    private waitingExit = 0;

    /** 离开关卡并播放退场动画。
     * @param exitingPlayer 申请退出的玩家。
     */
    exit(exitingPlayer?: minecraft.Player) {
        // 如果已进入退出程序，终止运行
        if (this.exiting) return;

        // 如果有玩家手动退出，该玩家必须为服务器管理员且二次确认退出，若不符合这些条件则终止运行
        if (exitingPlayer) {
            // 如果玩家不是服务器管理员，提示玩家并终止运行
            if (exitingPlayer.playerPermissionLevel <= minecraft.PlayerPermissionLevel.Member) {
                lib.PlayerUtils.notify(exitingPlayer, {
                    message: { translate: "chat.quit.lowPermission" },
                    sound: "mob.villager.no",
                });
                return;
            }

            // 如果玩家首次进行退出程序，开始 5 秒计时，提示玩家并终止运行
            if (this.waitingExit === 0) {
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
        }

        // 设置为正在退出
        this.exiting = true;

        // 终止所有时间线和事件，重新挂上菜单的监听
        this.menu.activate();

        // 禁止玩家操作面板
        this.board.operable = false;

        // 撤销辅助网格
        this.board.removeGrid();

        // 播放退场动画，并在播放结束之后返回菜单
        this.game.animationManager.exitLevelAnimation(this, {
            onSceneLoaded: () => {
                lib.PlayerUtils.getAll().forEach(player => player.runCommand("clear @s"));
            },
            onFadeOut: () => {
                const { mode, chapter } = this.menu;
                // 回到菜单时停在本章，默认选中第 1 关
                this.menu.start(mode, chapter, 1);
            },
        });
    }

    // #endregion
    // #region - 查询

    /** 行线索是否已被标记。 */
    isRowCluesMarked(row: number): boolean {
        return this.board.isRowCluesMarked(row);
    }

    /** 列线索是否已被标记。 */
    isColumnCluesMarked(column: number): boolean {
        return this.board.isColumnCluesMarked(column);
    }

    /** 判断一行的若干格子是否都处于同一状态。 */
    isRowAllInSameState(row: number, from: number, to: number, state: picross.CellState): boolean {
        for (let column = from; column <= to; column++) {
            if (this.puzzle.getCellState(row, column) !== state) return false;
        }
        return true;
    }

    // #endregion
}
