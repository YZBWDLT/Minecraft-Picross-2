// *-*-*-*-*-*-* 教程关卡 *-*-*-*-*-*-*
// 教程关卡的定义。
// 教程需要固定的流程和严格的限制，不能照搬 Level 的「解谜即通关」流程，因此流程层单独实现；
// 面板操作（铺盘、方块改写、玩家交互）与 Level 共用 Board。
import * as minecraft from "@minecraft/server";
import * as lib from "../lib";
import * as picross from "./picross";
import * as common from "./common";
import { Board } from "./board";
import { LevelAnimation } from "./animation";
import { defaultAnimationSettings } from "./animation";
/** 代表一个教程关卡。 */
export class TutorialLevel {
    constructor(game, menu, mode, data, steps) {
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
    game;
    /** 该教程对应的选关界面。 */
    menu;
    /** 该教程所属的模式。 */
    mode;
    /** 教程关卡的全部步骤。 */
    steps;
    /** 代表本关使用的数织实例。 */
    puzzle;
    /** 本关的面板。 */
    board;
    /** 本关的名称，应指定为语言文件键名。 */
    name;
    /** 通关后展示的图案结构 ID。 */
    figureStructureId;
    // ===== 步骤限制 =====
    /** 玩家可以标记何位置的格子方块。每一步开始时都会被重置为空数组。设置为`true`时代表可以任意标记格子方块。 */
    canMarkCells = [];
    /** 玩家可以在何位置用格子方块复原。每一步开始时都会被重置为空数组。设置为`true`时代表可以任意复原。 */
    canPlaceCells = [];
    /** 玩家可以破坏何位置的格子方块。每一步开始时都会被重置为空数组。设置为`true`时代表可以任意破坏格子方块。 */
    canBreakCells = [];
    /** 玩家可以标记哪行线索方块。每一步开始时都会被重置为空数组。设置为`true`时代表可以任意标记线索方块。 */
    canMarkRowClues = [];
    /** 玩家可以标记哪列线索方块。每一步开始时都会被重置为空数组。设置为`true`时代表可以任意标记线索方块。 */
    canMarkColumnClues = [];
    /** 交给面板使用的规则。 */
    policy = {
        canBreakCell: pos => this.allows(this.canBreakCells, pos),
        canPlaceCell: pos => this.allows(this.canPlaceCells, pos),
        canMarkCell: pos => this.allows(this.canMarkCells, pos),
        canMarkClue: (type, index) => this.allowsIndex(type === "row" ? this.canMarkRowClues : this.canMarkColumnClues, index),
    };
    /** 白名单里是否包含这个格子。 */
    allows(list, pos) {
        if (list === true)
            return true;
        return list.some(item => item.row === pos.row && item.column === pos.column);
    }
    /** 白名单里是否包含这个行号或列号。 */
    allowsIndex(list, index) {
        return list === true || list.includes(index);
    }
    /** 恢复默认的限制：除了道具本身，什么都不能做。 */
    resetLimits() {
        this.canBreakCells = [];
        this.canPlaceCells = [];
        this.canMarkCells = [];
        this.canMarkRowClues = [];
        this.canMarkColumnClues = [];
    }
    // ===== 教程流程 =====
    /** 当前运行到的步骤。 */
    currentStep = 0;
    /** 当前步骤已经等待的游戏刻数。 */
    stepTime = 0;
    /** 退场流程是否已经启动。 */
    exiting = false;
    /** 清空上一阶段的时间线与事件，重新挂上教程需要的监听。 */
    activate() {
        // 终止所有时间线和事件
        lib.gameSystem.unsubscribeAllTimelines();
        lib.gameSystem.unsubscribeAllEvents();
        // ===== 玩家破坏方块检测 =====
        // 只有当前步骤允许的格子方块可以被挖掉，不阻止开发者
        lib.gameSystem.subscribeEvent("playerBreakBlockTest", minecraft.world.beforeEvents.playerBreakBlock, event => this.board.handleBreak(event));
        // ===== 玩家使用物品检测 =====
        lib.gameSystem.subscribeEvent("playerUseItemTest", minecraft.world.afterEvents.itemUse, event => {
            if (event.itemStack.typeId === common.QuitLevelId)
                this.exit();
        });
        // ===== 玩家与方块交互检测 =====
        // 只有当前步骤允许的格子方块与线索方块可以被交互
        lib.gameSystem.subscribeEvent("playerInteractWithBlockTest", minecraft.world.beforeEvents.playerInteractWithBlock, event => this.board.handleInteract(event));
    }
    /** 立刻开始教程的第 1 步，然后按照 steps 依次运行。 */
    start() {
        LevelAnimation.playStartAnimation(this, {
            onBoardAppear: () => {
                lib.PlayerUtils.getAll().forEach(player => player.playMusic("game_1", { loop: true }));
            },
            onFinished: () => {
                // 给予玩家道具，并放上辅助网格
                lib.PlayerUtils.getAll().forEach(player => {
                    lib.ItemUtils.inventory.set(player, 0, common.PencilAndEraserId, { itemLock: minecraft.ItemLockMode.slot });
                    lib.ItemUtils.inventory.set(player, 1, common.CellBlockId, { itemLock: minecraft.ItemLockMode.slot });
                    lib.ItemUtils.inventory.set(player, 8, common.QuitLevelId, { itemLock: minecraft.ItemLockMode.slot });
                });
                this.board.setGrid();
                // 面板已经就绪，开始第 1 步
                this.runStep();
            },
        });
    }
    /** 运行当前步骤，并驱动它进入下一步。 */
    runStep() {
        const step = this.steps[this.currentStep];
        if (step === undefined)
            return;
        this.stepTime = 0;
        // 时间线先挂上、再执行 run：run 里如果直接退场（最后一步），会把这条时间线一起清掉
        lib.gameSystem.unsubscribeTimeline("tutorialStep");
        lib.gameSystem.subscribeTimeline("tutorialStep", () => {
            this.stepTime++;
            // 有 wait 的步骤必须等到它满足，绝不会自动跳过
            if (step.wait !== undefined) {
                let done;
                try {
                    done = step.wait(this, this.stepTime);
                }
                catch (cause) {
                    minecraft.world.sendMessage(`§c教程第 ${this.currentStep + 1} 步出错：${cause}`);
                    return false;
                }
                if (!done)
                    return;
                this.advance();
                return;
            }
            // 没有 wait 的步骤，等待 nextStepDelay 后自动进入下一步
            if (this.stepTime >= (step.nextStepDelay ?? 100))
                this.advance();
        });
        step.run(this);
    }
    /** 进入下一步。 */
    advance() {
        lib.gameSystem.unsubscribeTimeline("tutorialStep");
        this.nextStep();
        this.runStep();
    }
    /** 跳转到下一步，并重置上一步的限制。 */
    nextStep() {
        this.resetLimits();
        this.currentStep++;
    }
    /** 播放通关动画。固定使用默认的动画时长，不受玩家设置的影响。 */
    finish() {
        this.board.operable = false;
        this.board.removeGrid();
        LevelAnimation.playFinishAnimation(this, {}, defaultAnimationSettings);
    }
    /** 离开教程关卡并播放退场动画。 */
    exit() {
        if (this.exiting)
            return;
        this.exiting = true;
        // 终止所有时间线和事件，重新挂上菜单的监听
        this.menu.activate();
        // 禁止玩家操作面板
        this.board.operable = false;
        // 撤销辅助网格
        this.board.removeGrid();
        // 播放退场动画，并在播放结束之后返回菜单
        LevelAnimation.playExitAnimation(this, {
            onSceneLoaded: () => {
                lib.PlayerUtils.getAll().forEach(player => player.runCommand("clear @s"));
            },
            onFadeOut: () => {
                const { page, mode, chapter } = this.menu;
                // 回到菜单时停在本章，默认选中第 1 关
                this.menu.start(page, mode, chapter, 1);
            },
        });
    }
    // ===== 查询 =====
    /** 行线索是否已被标记。 */
    isRowCluesMarked(row) {
        return this.board.isRowCluesMarked(row);
    }
    /** 列线索是否已被标记。 */
    isColumnCluesMarked(column) {
        return this.board.isColumnCluesMarked(column);
    }
    /** 判断一行的若干格子是否都处于同一状态。 */
    isRowAllInSameState(row, from, to, state) {
        for (let column = from; column <= to; column++) {
            if (this.puzzle.getCellState(row, column) !== state)
                return false;
        }
        return true;
    }
}
