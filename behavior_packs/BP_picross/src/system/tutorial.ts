// *-*-*-*-*-*-* 教程关卡 *-*-*-*-*-*-*
// 教程关卡的定义。
// 教程需要固定的流程和严格的限制，不能照搬 Level 的「解谜即通关」流程，因此流程层单独实现；
// 面板操作（铺盘、方块改写、玩家交互）与 Level 共用 Board。

import * as minecraft from "@minecraft/server";
import * as lib from "../lib";
import * as picross from "./picross";
import * as constants from "../constants";
import type { Mode } from "../constants";
import type { LevelData } from "../registry/levels";
import { Board, type BoardLayout, type BoardPolicy } from "./board";
import { LevelAnimation } from "./animation";
import { defaultAnimationSettings } from "./settings";
import type { Menu } from "./menu";

/** 代表一个教程关卡的每一步。 */
interface TutorialLevelStep {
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
    constructor(menu: Menu, mode: Mode, data: LevelData, steps: readonly TutorialLevelStep[]) {
        this.menu = menu;
        this.mode = mode;
        this.steps = steps;
        this.name = data.name;
        this.figureStructureId = data.figureStructureId;
        this.game = new picross.PicrossGame(data, data);
        this.board = new Board(this.game);
        this.board.policy = this.policy;

        // 先挂监听再启动：start 里会开一条时间线，晚于 activate 才不会被它清掉
        this.activate();
        this.start();
    }

    /** 该教程对应的选关界面。 */
    readonly menu: Menu;

    /** 该教程所属的模式。 */
    readonly mode: Mode;

    /** 教程关卡的全部步骤。 */
    readonly steps: readonly TutorialLevelStep[];

    /** 代表本关使用的数织实例。 */
    readonly game: picross.PicrossGame;

    /** 本关的面板。 */
    readonly board: Board;

    /** 本关的名称，应指定为语言文件键名。 */
    readonly name: string | undefined;

    /** 通关后展示的图案结构 ID。 */
    readonly figureStructureId: string | undefined;

    /** 本关的面板布局。 */
    get boardLayout(): BoardLayout {
        return this.board.layout;
    }

    /** 面板是否可操作。播放动画时会临时关闭。 */
    get boardOperable(): boolean {
        return this.board.operable;
    }

    set boardOperable(value: boolean) {
        this.board.operable = value;
    }

    // ===== 步骤限制 =====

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

    /** 交给面板使用的规则。箭头方块在教程里一律不允许标记。 */
    private readonly policy: BoardPolicy = {
        canBreakCell: pos => this.allows(this.canBreakCells, pos),
        canPlaceCell: pos => this.allows(this.canPlaceCells, pos),
        canMarkCell: pos => this.allows(this.canMarkCells, pos),
        canMarkClue: (kind, index) => this.allowsIndex(kind === "row" ? this.canMarkRowClues : this.canMarkColumnClues, index),
        canMarkFreeClue: () => false,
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

    // ===== 教程流程 =====

    /** 当前运行到的步骤。 */
    private currentStep = 0;

    /** 当前步骤已经等待的游戏刻数。 */
    private stepTime = 0;

    /** 退场流程是否已经启动。 */
    private exiting = false;

    /** 清空上一阶段的时间线与事件，重新挂上教程需要的监听。 */
    activate() {
        // 终止所有时间线和事件
        lib.gameSystem.unsubscribeAllTimelines();
        lib.gameSystem.unsubscribeAllEvents();

        // ===== 玩家破坏方块检测 =====
        // 只有当前步骤允许的格子方块可以被挖掉，不阻止开发者
        lib.gameSystem.subscribeEvent("playerBreakBlockTest", minecraft.world.beforeEvents.playerBreakBlock, event =>
            this.board.handleBreak(event),
        );

        // ===== 玩家使用物品检测 =====
        lib.gameSystem.subscribeEvent("playerUseItemTest", minecraft.world.afterEvents.itemUse, event => {
            if (event.itemStack.typeId === constants.QuitLevelId) this.exit();
        });

        // ===== 玩家与方块交互检测 =====
        // 只有当前步骤允许的格子方块与线索方块可以被交互
        lib.gameSystem.subscribeEvent("playerInteractWithBlockTest", minecraft.world.beforeEvents.playerInteractWithBlock, event =>
            this.board.handleInteract(event),
        );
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
                    lib.ItemUtils.inventory.set(player, 0, constants.PencilAndEraserId, { itemLock: minecraft.ItemLockMode.slot });
                    lib.ItemUtils.inventory.set(player, 1, constants.CellBlockId, { itemLock: minecraft.ItemLockMode.slot });
                    lib.ItemUtils.inventory.set(player, 8, constants.QuitLevelId, { itemLock: minecraft.ItemLockMode.slot });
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

    /** 播放通关动画。固定使用默认的动画时长，不受玩家设置的影响。 */
    finish() {
        this.boardOperable = false;
        this.board.removeGrid();
        LevelAnimation.playFinishAnimation(this, {}, defaultAnimationSettings);
    }

    /** 离开教程关卡并播放退场动画。 */
    exit() {
        if (this.exiting) return;
        this.exiting = true;

        // 终止所有时间线和事件，重新挂上菜单的监听
        this.menu.activate();

        // 禁止玩家操作面板
        this.boardOperable = false;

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
    isRowCluesMarked(row: number): boolean {
        return this.board.isRowCluesMarked(row);
    }

    /** 列线索是否已被标记。 */
    isColumnCluesMarked(column: number): boolean {
        return this.board.isColumnCluesMarked(column);
    }
}

/** 判断一行的若干格子是否都处于同一状态。 */
function rowAll(level: TutorialLevel, row: number, from: number, to: number, state: picross.CellState): boolean {
    for (let column = from; column <= to; column++) {
        if (level.game.getCellState(row, column) !== state) return false;
    }
    return true;
}

/** 主线教程的全部步骤。
 * @remarks 坐标一律为 0 基：行 0~4、列 0~4。按 5×5 的「笑脸」编写。
 */
const mainTutorialSteps: TutorialLevelStep[] = [
    {
        run: () => {
            lib.PlayerUtils.broadcast({ sound: "random.pop", message: { translate: "chat.tutorial.main.step1" } });
        },
    },
    {
        run: () => {
            lib.PlayerUtils.broadcast({ sound: "random.pop", message: { translate: "chat.tutorial.main.step2" } });
        },
    },
    {
        run: () => {
            lib.PlayerUtils.broadcast({ sound: "random.pop", message: { translate: "chat.tutorial.main.step3" } });
        },
    },
    {
        run: () => {
            lib.PlayerUtils.broadcast({ sound: "random.pop", message: { translate: "chat.tutorial.main.step4" } });
        },
    },
    {
        run: level => {
            lib.PlayerUtils.broadcast({ sound: "random.pop", message: { translate: "chat.tutorial.main.step5" } });
            // 允许玩家破坏最下排
            level.canBreakCells = [
                { row: 4, column: 0 },
                { row: 4, column: 1 },
                { row: 4, column: 2 },
                { row: 4, column: 3 },
                { row: 4, column: 4 },
            ];
        },
        wait: (level, time) => {
            if (time === 100)
                lib.PlayerUtils.broadcast({ sound: "random.pop", message: { translate: "chat.tutorial.main.step5.waiting" } });
            return rowAll(level, 4, 0, 4, picross.CellState.Filled);
        },
    },
    {
        run: () => {
            lib.PlayerUtils.broadcast({ sound: "random.pop", message: { translate: "chat.tutorial.main.step6" } });
        },
    },
    {
        run: () => {
            lib.PlayerUtils.broadcast({ sound: "random.pop", message: { translate: "chat.tutorial.main.step7" } });
        },
    },
    {
        run: level => {
            lib.PlayerUtils.broadcast({ sound: "random.pop", message: { translate: "chat.tutorial.main.step8" } });
            // 允许玩家标记第 3 行（中间的空行）
            level.canMarkCells = [
                { row: 2, column: 0 },
                { row: 2, column: 1 },
                { row: 2, column: 2 },
                { row: 2, column: 3 },
                { row: 2, column: 4 },
            ];
        },
        wait: (level, time) => {
            if (time === 100)
                lib.PlayerUtils.broadcast({ sound: "random.pop", message: { translate: "chat.tutorial.main.step8.waiting" } });
            return rowAll(level, 2, 0, 4, picross.CellState.Blank);
        },
    },
    {
        run: level => {
            lib.PlayerUtils.broadcast({ sound: "random.pop", message: { translate: "chat.tutorial.main.step9" } });
            // 允许玩家标记第 3 行和第 5 行的线索方块
            level.canMarkRowClues = [2, 4];
        },
        wait: (level, time) => {
            if (time === 100)
                lib.PlayerUtils.broadcast({ sound: "random.pop", message: { translate: "chat.tutorial.main.step9.waiting" } });
            return level.isRowCluesMarked(2) && level.isRowCluesMarked(4);
        },
    },
    {
        run: () => {
            lib.PlayerUtils.broadcast({ sound: "random.pop", message: { translate: "chat.tutorial.main.step10" } });
        },
    },
    {
        run: level => {
            lib.PlayerUtils.broadcast({ sound: "random.pop", message: { translate: "chat.tutorial.main.step11" } });
            // 把前面的更改全部擦掉，回到初始盘面
            level.board.reset();
        },
    },
    {
        run: () => {
            lib.PlayerUtils.broadcast({ sound: "random.pop", message: { translate: "chat.tutorial.main.step12" } });
        },
    },
    {
        run: () => {
            lib.PlayerUtils.broadcast({ sound: "random.pop", message: { translate: "chat.tutorial.main.step13" } });
        },
    },
    {
        run: () => {
            lib.PlayerUtils.broadcast({ sound: "random.pop", message: { translate: "chat.tutorial.main.step14" } });
        },
    },
    {
        run: level => {
            lib.PlayerUtils.broadcast({ sound: "random.pop", message: { translate: "chat.tutorial.main.step15" } });
            // 允许玩家破坏两列「2 1」的第二个方块
            level.canBreakCells = [
                { row: 1, column: 1 },
                { row: 1, column: 3 },
            ];
        },
        wait: (level, time) => {
            if (time === 100)
                lib.PlayerUtils.broadcast({ sound: "random.pop", message: { translate: "chat.tutorial.main.step15.waiting" } });
            const game = level.game;
            return game.getCellState(1, 1) === picross.CellState.Filled && game.getCellState(1, 3) === picross.CellState.Filled;
        },
    },
    {
        run: level => {
            lib.PlayerUtils.broadcast({ sound: "random.pop", message: { translate: "chat.tutorial.main.step16" } });
            // 全部放开，让玩家自己解完
            level.canBreakCells = true;
            level.canPlaceCells = true;
            level.canMarkCells = true;
            level.canMarkRowClues = true;
            level.canMarkColumnClues = true;
        },
        wait: (level, time) => {
            if (time === 100)
                lib.PlayerUtils.broadcast({ sound: "random.pop", message: { translate: "chat.tutorial.main.step16.waiting" } });
            return level.game.isSolved();
        },
    },
    {
        run: level => {
            // 播放和普通关卡相同的通关动画（时长固定为默认值）
            level.finish();
        },
        nextStepDelay: 240,
    },
    {
        run: () => {
            lib.PlayerUtils.broadcast({ sound: "random.pop", message: { translate: "chat.tutorial.main.step17" } });
            lib.PlayerUtils.getAll().forEach(player => player.playMusic("finish", { loop: true }));
        },
    },
    {
        run: () => {
            lib.PlayerUtils.broadcast({ sound: "random.pop", message: { translate: "chat.tutorial.main.step18" } });
        },
    },
    {
        run: () => {
            lib.PlayerUtils.broadcast({ sound: "random.pop", message: { translate: "chat.tutorial.main.step19" } });
        },
    },
    {
        run: level => {
            lib.PlayerUtils.broadcast({ sound: "random.pop", message: { translate: "chat.tutorial.main.step20" } });
            level.exit();
        },
    },
];

/** 创建一个教程关卡。每次进入教程都要新建一个实例，步骤定义在实例之间共享。 */
export function createTutorial(menu: Menu, mode: Mode, data: LevelData): TutorialLevel {
    return new TutorialLevel(menu, mode, data, mainTutorialSteps);
}
