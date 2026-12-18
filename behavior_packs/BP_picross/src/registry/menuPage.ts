// *-*-*-*-*-*-* 页面注册表 *-*-*-*-*-*-*
// 注册所有的主菜单页面信息。

import { world } from "@minecraft/server";
import { MenuPageType } from "../system/common";
import type { MenuPageDefinition } from "../system/menu/page";
import { levels } from "./level";

/** 选择普通关卡使用的主菜单。 */
export const chooseNormalLevelMenu: MenuPageDefinition = {
    description: {
        type: MenuPageType.ChooseLevel,
    },
    components: {
        actionbar: {
            // 返回格式： (X)-(X) | (LEVEL NAME or ???) | (X)x(X)
            text: menu => {
                // 当前选中的网格按钮即为选中的关卡
                const level = menu.pageManager.gridButtonSelected;

                const levelData = levels[menu.mode][menu.chapter]?.[level - 1];
                if (levelData === undefined) return;

                const width = levelData.columnClues.length;
                const height = levelData.rowClues.length;
                // 未通关的关卡不剧透名字
                const name = menu.game.progress.isCleared(menu.mode, menu.chapter, level)
                    ? { translate: levelData.name }
                    : { text: "???" };
                return [{ text: `${menu.chapter}-${level} | ` }, name, { text: ` §r(${width}x${height})` }];
            },
        },
        buttons: [
            // 教程按钮
            {
                buttonId: "picross:level_button_tutorial",
                buttonLocation: [15, 1],
                buttonSize: [3, 3],
                onClick: menu => {
                    menu.startTutorial();
                },
            },
            // 退出按钮
            {
                buttonId: "picross:level_button_quit",
                buttonLocation: [-15, 1],
                buttonSize: [3, 3],
                onClick: menu => {
                    world.sendMessage("awa");
                },
            },
        ],
        buttonGrid: {
            buttonCount: 15,
            gridFrom: [-10, 4],
            gridSize: [20, 10],
            solvedCondition: (menu, game) => {
                // 依次获取 15 个关卡的完成状态并返回
                const solved: boolean[] = [];
                for (let level = 1; level <= 15; level++) {
                    solved.push(game.progress.isCleared(menu.mode, menu.chapter, level));
                }
                return solved;
            },
            onClick: (result, menu) => {
                // 如果之前未按下，则改为按下状态，并显示图像
                if (!result.isPressed) {
                    menu.pageManager.showFigure(menu.pageManager.gridButtonSelected);
                    menu.pageManager.showActionbar();
                    return;
                }
                // 否则直接开始游戏
                menu.startLevel(menu.pageManager.gridButtonSelected);
            },
        },
        figureArea: {
            figureFrom: [-10, -20],
            figureSize: [20, 20],
        },
        pageSelector: {
            location: [0, 19.0],
            maxPage: () => {
                return levels.main.length - 1;
            },
            onClick: (result, menu) => {
                menu.chapter = result.page;
            },
        },
    },
    events: {
        onPlaced: menu => {
            // 将已选中的网格设置为按下状态
            menu.pageManager.setGridButtonClicked();
        },
    },
};

export const mainMenu: MenuPageDefinition = {
    description: {
        type: MenuPageType.MainMenu,
    },
    components: {},
};

export const testMenu: MenuPageDefinition = {
    description: {
        type: MenuPageType.MainMenu,
    },
    components: {
        buttonGrid: {
            buttonCount: 15,
            gridFrom: [-10, 0],
            gridSize: [20, 10],
            onClick: (result, menu, game) => {
                const { index, isPressed, isSolved } = result;
                world.sendMessage(`index = ${index}, isPressed = ${isPressed}, isSolved = ${isSolved}, `);
            },
            solvedCondition: () => {},
        },
        pageSelector: {
            location: [0, 19.0],
            maxPage: () => {
                return 3;
            },
            onClick: result => {
                const { page, maxPage } = result;
                world.sendMessage(`page = ${page}, maxPage = ${maxPage}`);
            },
        },
    },
};
