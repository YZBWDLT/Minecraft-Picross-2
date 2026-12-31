// *-*-*-*-*-*-* 页面注册表 *-*-*-*-*-*-*
// 注册所有的主菜单页面信息。

import { Player, world, type Vector3 } from "@minecraft/server";
import { MenuPageType } from "../system/common";
import type { MenuPageDefinition } from "../system/menu/page";
import { levels } from "./level";
import { EntityUtils, PlayerUtils } from "../lib";

/** 开始游戏按钮的膨胀倍数。 */
const StartGameButtonInflation = 2.5;

/** 游戏开始前的主菜单。 */
export const mainMenuBeforeOpen: MenuPageDefinition = {
    description: {
        type: MenuPageType.MainMenu,
    },
    components: {
        buttons: [
            {
                buttonId: "picross:start_game_button",
                buttonLocation: [0, 6],
                buttonSize: [10.5 * StartGameButtonInflation, 2.5 * StartGameButtonInflation],
                onClick: () => {
                    world.sendMessage("§c开幕暂未加入，敬请期待！");
                },
            },
        ],
    },
    events: {
        onPlaced: (menu, game) => {
            const location = game.themeManager.current.getOffsetLocation(0.5, 1, -5.5);
            EntityUtils.add("picross:title", location);
        },
    },
};

export const mainMenu: MenuPageDefinition = {
    description: {
        type: MenuPageType.MainMenu,
    },
    components: {
        buttons: [
            {
                buttonId: "picross:title",
                buttonLocation: [0, -10],
                buttonSize: [38, 11],
                onClick: () => {
                    world.sendMessage("§c未来将有更多功能，敬请期待！");
                },
            },
            {
                buttonId: "picross:start_game_button",
                buttonLocation: [0, 2],
                buttonSize: [10.5 * StartGameButtonInflation, 2.5 * StartGameButtonInflation],
                onClick: menu => {
                    menu.pageManager.place(chooseNormalLevelMenu);
                },
            },
            {
                buttonId: "picross:mini_game_button",
                buttonLocation: [-11, 8],
                buttonSize: [10.5, 2.5],
                onClick: () => {
                    world.sendMessage("§c迷你游戏暂未加入，敬请期待！");
                },
            },
            {
                buttonId: "picross:mosaic_button",
                buttonLocation: [0, 8],
                buttonSize: [10.5, 2.5],
                onClick: () => {
                    world.sendMessage("§c拼图模式暂未加入，敬请期待！");
                },
            },
            {
                buttonId: "picross:custom_mode_button",
                buttonLocation: [11, 8],
                buttonSize: [10.5, 2.5],
                onClick: () => {
                    world.sendMessage("§c自定义模式暂未加入，敬请期待！");
                },
            },
            {
                buttonId: "picross:theme_button",
                buttonLocation: [-3, 12],
                buttonSize: [2.5, 2.5],
                onClick: () => {
                    world.sendMessage("§c主题暂未加入，敬请期待！");
                },
            },
            {
                buttonId: "picross:settings_button",
                buttonLocation: [3, 12],
                buttonSize: [2.5, 2.5],
                onClick: (menu, game) => {
                    menu.pageManager.place(settingsMenu);
                },
            },
        ],
        music: {
            id: "main_menu",
        },
    },
};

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
                buttonId: "picross:tutorial_button",
                buttonLocation: [15, 1],
                buttonSize: [3, 3],
                onClick: menu => {
                    menu.startTutorial();
                },
            },
            // 退出按钮
            {
                buttonId: "picross:quit_button",
                buttonLocation: [-15, 1],
                buttonSize: [3, 3],
                onClick: menu => {
                    menu.pageManager.place(mainMenu);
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
        music: {
            id: "select_common_level",
        },
    },
    events: {
        onPlaced: menu => {
            // 将已选中的网格设置为按下状态
            menu.pageManager.setGridButtonClicked();
        },
    },
};

/** 设置界面使用的主菜单。 */
export const settingsMenu: MenuPageDefinition = {
    description: {
        type: MenuPageType.Settings,
    },
    components: {
        buttons: [
            // 退出按钮
            {
                buttonId: "picross:quit_button",
                buttonLocation: [-18, -15],
                buttonSize: [3, 3],
                onClick: menu => {
                    menu.pageManager.place(mainMenu);
                },
            },
            // 自动补全设置
            {
                buttonId: "picross:button_toggle",
                buttonSize: [7.5, 4],
                buttonLocation: [17.5, -9],
                onSpawn: (menu, game, entity) => {
                    entity.setProperty("picross:on", game.settings.autoCorrect);
                },
                onClick: (menu, game, entity) => {
                    const current = game.settings.autoCorrect;
                    game.settings.autoCorrect = !current;
                    game.settings.save();
                    entity.setProperty("picross:on", !current);
                },
            },
            // 自动标记设置
            {
                buttonId: "picross:button_toggle",
                buttonSize: [7.5, 4],
                buttonLocation: [17.5, -3],
                onSpawn: (menu, game, entity) => {
                    entity.setProperty("picross:on", game.settings.autoMark);
                },
                onClick: (menu, game, entity) => {
                    const current = game.settings.autoMark;
                    game.settings.autoMark = !current;
                    game.settings.save();
                    entity.setProperty("picross:on", !current);
                },
            },
            // 分离铅笔与橡皮设置
            {
                buttonId: "picross:button_toggle",
                buttonSize: [7.5, 4],
                buttonLocation: [17.5, 3],
                onSpawn: (menu, game, entity) => {
                    entity.setProperty("picross:on", game.settings.splitPencilAndEraser);
                },
                onClick: (menu, game, entity) => {
                    const current = game.settings.splitPencilAndEraser;
                    game.settings.splitPencilAndEraser = !current;
                    game.settings.save();
                    entity.setProperty("picross:on", !current);
                },
            },
            // 启用动画设置
            {
                buttonId: "picross:button_toggle",
                buttonSize: [7.5, 4],
                buttonLocation: [17.5, 9],
                onSpawn: (menu, game, entity) => {
                    entity.setProperty("picross:on", game.settings.enableAnimation);
                },
                onClick: (menu, game, entity) => {
                    const current = game.settings.enableAnimation;
                    game.settings.enableAnimation = !current;
                    game.settings.save();
                    entity.setProperty("picross:on", !current);
                },
            },
            // 自动展示图案设置
            {
                buttonId: "picross:button_toggle",
                buttonSize: [7.5, 4],
                buttonLocation: [17.5, 15],
                onSpawn: (menu, game, entity) => {
                    entity.setProperty("picross:on", game.settings.autoShowFigure);
                },
                onClick: (menu, game, entity) => {
                    const current = game.settings.autoShowFigure;
                    game.settings.autoShowFigure = !current;
                    game.settings.save();
                    entity.setProperty("picross:on", !current);
                },
            },
        ],
        music: { id: "main_menu" },
    },
    events: {
        onPlaced: (menu, game) => {
            const location = (x: number, y: number, z: number): Vector3 => {
                return game.themeManager.current.getOffsetLocation(x, y, z);
            };
            EntityUtils.add("picross:setting_auto_correct", location(-2.5, 1, -9));
            EntityUtils.add("picross:setting_auto_mark", location(-2.5, 1, -3));
            EntityUtils.add("picross:setting_split_pencil_and_eraser", location(-2.5, 1, 3));
            EntityUtils.add("picross:setting_enable_animation", location(-2.5, 1, 9));
            EntityUtils.add("picross:setting_auto_show_figure", location(-2.5, 1, 15));
        },
    },
};

export const testMenu: MenuPageDefinition = {
    description: {
        type: MenuPageType.MainMenu,
    },
    components: {
        buttonGrid: {
            buttonCount: 15,
            gridFrom: [-25, -25],
            gridSize: [35, 35],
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
