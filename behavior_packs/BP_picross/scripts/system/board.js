// *-*-*-*-*-*-* 关卡面板 *-*-*-*-*-*-*
// 面板的几何定义与布局计算。只做计算，不写入世界。
import * as minecraft from "@minecraft/server";
import * as picross from "./picross";
import { getCurrentTheme } from "../registry/theme";
import { settings } from "./settings";
/** 获取一局数织游戏所对应的面板布局。 */
export function getLayout(game) {
    const rowClues = game.rowClues;
    const columnClues = game.columnClues;
    const height = rowClues.length;
    const width = columnClues.length;
    if (height === 0 || width === 0)
        throw new Error("面板尺寸为 0，无法放置面板");
    // 空线索用 0 表示
    const rows = rowClues.map(clue => (clue.length === 0 ? [0] : clue));
    const columns = columnClues.map(clue => (clue.length === 0 ? [0] : clue));
    // 线索区大小取所有行列里最宽的那一条
    const clueColumns = Math.max(...rows.map(clue => clue.length));
    const clueRows = Math.max(...columns.map(clue => clue.length));
    const panelWidth = width + clueColumns;
    const panelHeight = height + clueRows;
    const center = getCurrentTheme(settings).boardCenter;
    // 将面板放在正中间
    const boardX = center.x - Math.floor(panelWidth / 2) + clueColumns;
    const boardZ = center.z - Math.floor(panelHeight / 2) + clueRows;
    const cellY = center.y;
    const numberY = center.y + 1;
    const boardRowVolumes = [];
    for (let row = 0; row < height; row++) {
        boardRowVolumes.push({
            row,
            from: { x: boardX, y: cellY, z: boardZ + row },
            to: { x: boardX + width - 1, y: cellY, z: boardZ + row },
        });
    }
    // 行线索：右对齐到面板左边
    const rowClueList = [];
    for (let row = 0; row < height; row++) {
        const clue = rows[row];
        if (clue === undefined)
            continue;
        for (let index = 0; index < clue.length; index++) {
            const value = clue[index];
            if (value === undefined)
                continue;
            rowClueList.push({
                row,
                value,
                location: { x: boardX - (clue.length - index), y: numberY, z: boardZ + row },
            });
        }
    }
    // 列线索：下对齐到面板上边
    const columnClueList = [];
    for (let column = 0; column < width; column++) {
        const clue = columns[column];
        if (clue === undefined)
            continue;
        for (let index = 0; index < clue.length; index++) {
            const value = clue[index];
            if (value === undefined)
                continue;
            columnClueList.push({
                value,
                location: { x: boardX + column, y: numberY, z: boardZ - (clue.length - index) },
            });
        }
    }
    // 锁定格直接由行列坐标换算
    const locked = game.getLockedCells().map(position => ({
        x: position.column + boardX,
        y: cellY,
        z: position.row + boardZ,
    }));
    return {
        startLocation: { x: boardX, y: cellY, z: boardZ },
        cellCenter: { x: boardX + (width - 1) / 2, y: cellY, z: boardZ + (height - 1) / 2 },
        boardVolume: { from: { x: boardX, y: cellY, z: boardZ }, to: { x: boardX + width - 1, y: cellY, z: boardZ + height - 1 } },
        panelVolume: {
            from: { x: boardX - clueColumns, y: cellY, z: boardZ - clueRows },
            to: { x: boardX + width - 1, y: cellY, z: boardZ + height - 1 },
        },
        boardRowVolumes,
        rowClues: rowClueList,
        columnClues: columnClueList,
        locked,
    };
}
