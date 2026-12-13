import type { Level, LevelData } from "../system/level";

export const gapTestLevel1: LevelData = {
    name: "间隔线索：普通关卡测试",
    rowClues: [
        ["g1", 3, "g1"],
        ["g1", 3, "g1"],
        ["g1", 3, "g1"],
        ["g1", 3, "g1"],
        ["g1", 3, "g1"],
    ],
    columnClues: [[0], [5], [5], [5], [0]],
};

export const gapTestLevel2: LevelData = {
    name: "间隔线索：多解测试",
    rowClues: [["g1"], ["g1"], ["g1"], ["g1"], ["g1"]],
    columnClues: [["g1"], ["g1"], ["g1"], ["g1"], ["g1"]],
};

export const gapTestLevel3: LevelData = {
    name: "间隔线索：边缘0测试",
    gapFromBorder: true,
    rowClues: [
        ["g0", 2],
        ["g0", 2],
        ["g0", 2],
        ["g0", 2],
        ["g0", 2],
    ],
    columnClues: [[5], [5], [0], [0], [0]],
};

export const gapTestLevel4: LevelData = {
    name: "间隔线索：全行写法测试",
    rowClues: [{ gap: [1, 1, 1] }, { gap: [1, 1, 1] }, { gap: [1, 1, 1] }, { gap: [1, 1, 1] }, { gap: [1, 1, 1] }],
    columnClues: [[0], [5], [0], [5], [0]],
};

export const gapTestLevel5: LevelData = {
    name: "间隔线索：边缘1测试",
    gapFromBorder: true,
    rowClues: [
        ["g1", 2],
        ["g1", 2],
        ["g1", 2],
        ["g1", 2],
        ["g1", 2],
    ],
    columnClues: [[0], [5], [5], [0], [0]],
};

export const sizeTestLevel1: LevelData = {
    name: "非5倍数长方形关卡测试（13x14）",
    gapFromBorder: true,
    rowClues: [[1], [2], [3], [4], [5], [6], [7], [8], [9], [10], [11], [12], [13]],
    columnClues: [[1], [2], [3], [4], [5], [6], [7], [8], [9], [10], [11], [12], [13], [0]],
};

export const ClueTestLevel1: LevelData = {
    name: "线索方块外观测试",
    gapFromBorder: true,
    rowClues: [
        [0],
        [1],
        [2],
        [3],
        [4],
        [5],
        [6],
        [7],
        [8],
        [9],
        [10],
        [11],
        [12],
        [13],
        [14],
        [15],
        [0],
        [0],
        [0],
        [0],
        [0],
        [0],
        [0],
        [0],
        [0],
        [0],
        [0],
        [0],
        [0],
        [0],
    ],
    columnClues: [[16], [17], [18], [19], [20], [21], [22], [23], [24], [25], [26], [27], [28], [29], [30]],
};

export const ClueTestLevel2: LevelData = {
    name: "线索方块外观测试（蓝数字）",
    gapFromBorder: true,
    rowClues: [
        ["g0"],
        ["g1"],
        ["g2"],
        ["g3"],
        ["g4"],
        ["g5"],
        ["g6"],
        ["g7"],
        ["g8"],
        ["g9"],
        ["g10"],
        ["g11"],
        ["g12"],
        ["g13"],
        ["g14"],
        ["g15"],
        ["g0"],
        ["g0"],
        ["g0"],
        ["g0"],
        ["g0"],
        ["g0"],
        ["g0"],
        ["g0"],
        ["g0"],
        ["g0"],
        ["g0"],
        ["g0"],
        ["g0"],
        ["g0"],
    ],
    columnClues: [
        ["g16"],
        ["g17"],
        ["g18"],
        ["g19"],
        ["g20"],
        ["g21"],
        ["g22"],
        ["g23"],
        ["g24"],
        ["g25"],
        ["g26"],
        ["g27"],
        ["g28"],
        ["g29"],
        ["g30"],
    ],
};
