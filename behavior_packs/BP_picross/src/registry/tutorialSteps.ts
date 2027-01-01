// *-*-*-*-*-*-* 教程步骤注册表 *-*-*-*-*-*-*
// 注册所有的教程步骤。

import * as lib from "../lib";
import * as picross from "../system/picross";
import type { Mode } from "../system/common";
import type { TutorialLevelStep } from "../system/tutorial";

/** 主线教程的全部步骤。
 * @todo 在加入了多项设置后，需要仔细判别有哪些描述和现有的设置不符。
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
            return level.isRowAllInSameState(4, 0, 4, picross.CellState.Filled);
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
            return level.isRowAllInSameState(2, 0, 4, picross.CellState.Blank);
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
            // 把前面的更改全部擦掉，回到初始面板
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
            const puzzle = level.puzzle;
            return puzzle.getCellState(1, 1) === picross.CellState.Filled && puzzle.getCellState(1, 3) === picross.CellState.Filled;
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
            return level.puzzle.isSolved();
        },
    },
    {
        run: level => {
            // 播放和普通关卡相同的通关动画，等待图案展示并停留完毕后再继续
            level.finish();
        },
        wait: level => level.finishAnimationDone,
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

export const tutorialSteps: Record<Mode, TutorialLevelStep[]> = {
    /** 主线关卡。 */
    main: mainTutorialSteps,

    /** 迷你游戏 - 间隔模式。 */
    gap: [],

    /** 迷你游戏 - 打乱模式。 */
    shuffle: [],

    /** 迷你游戏 - 宽数字模式。 */
    wideClue: [],

    /** 迷你游戏 - 雷达模式。 */
    radar: [],

    /** 拼图模式。 */
    mosaic: [],

    /** 1 代普通关卡。 */
    picross1Normal: mainTutorialSteps,

    /** 1 代困难关卡。 */
    picross1Hard: [],

    /** 1 代间隔模式。 */
    picross1Gap: [],

    /** 1 代打乱模式。 */
    picross1Shuffle: [],
};
