// *-*-*-*-*-*-* 15x10 经典模式 *-*-*-*-*-*-*
// 全部章节的 15x10 经典模式数织关卡均存储于此。

import type { LevelData } from "../system/level";

export const steak: LevelData = {
    columnClues: [[2, 3], [1, 5, 2], [1, 6, 1], [2, 3, 1], [2, 4], [8], [8], [8], [1, 7], [2, 6], [3, 5], [3, 5], [3, 4, 1], [4, 3, 1], [5, 2]],
    rowClues: [[3, 7], [1, 5, 6], [8, 5], [2, 5, 2], [2, 8, 1], [13], [13], [1, 12], [2, 8, 1], [4, 3]],
    name: "levelName.steak",
    figureStructureId: "main:15x10/steak",
};

export const bat: LevelData = {
    columnClues: [[7], [6], [6], [4], [2, 1], [7], [7], [8], [4], [3, 1], [6], [4], [5], [3], [4]],
    rowClues: [[1, 1, 1, 1], [2, 3, 3], [4, 3, 5], [15], [15], [4, 4, 1, 1, 1], [2, 4, 1], [1, 1, 2, 1], [1], [0]],
    name: "levelName.bat",
    figureStructureId: "main:15x10/bat",
}

export const green: LevelData = {
    columnClues: [[0], [1], [2], [3], [4], [4], [5], [5, 3], [2, 5], [2, 5], [5], [5], [3], [2], [0]],
    rowClues: [[0], [3], [3], [1], [1], [8], [5, 6], [13], [10], [6]],
    name: "levelName.green",
    figureStructureId: "main:15x10/green",
}

export const loach: LevelData = {
    columnClues: [[3], [1, 2], [2, 1], [1, 2], [5, 1], [1, 1, 1, 1], [1, 3, 1], [1, 1, 1], [3, 1], [2, 3], [1, 3], [1, 2], [1, 1], [2, 2], [5]],
    rowClues: [[0], [5], [1, 2, 2], [15], [1, 1, 1, 1, 1], [2, 3, 4], [3, 3, 2], [8], [2], [0]],
    name: "levelName.loach",
    figureStructureId: "main:15x10/loach",
}

export const flying_fish: LevelData = {
    columnClues: [[3], [2, 2], [2, 1], [1, 2, 1], [1, 1], [7], [2, 1, 1], [2, 2, 1], [1, 2, 2], [1, 3, 3], [3, 6], [2, 2], [4], [2, 2], [6]],
    rowClues: [[5], [2, 2], [2, 2], [4, 2, 2], [2, 1, 4, 3], [2, 1, 3, 3, 1], [1, 1, 1, 3, 1], [2, 1, 3, 3], [10, 2], [2]],
    name: "levelName.flying_fish",
    figureStructureId: "main:15x10/flying_fish",
}