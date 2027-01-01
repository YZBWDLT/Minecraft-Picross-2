// *-*-*-*-*-*-* 主菜单页面 *-*-*-*-*-*-*
// 控制主菜单的所有页面的操控逻辑。

import * as minecraft from "@minecraft/server";
import * as common from "../common";
import type { MinecraftPicrossGame } from "../game";
import type { Menu } from "../menu";
import { BlockUtils, EntityUtils, gameSystem, JSUtils, PlayerUtils, StructureUtils } from "../../lib";
import { levels } from "../../registry/level";
import { mainMenu } from "../../registry/menuPage";
import { PicrossGame } from "../picross";

/** 网格按钮的前缀。 */
// [TODO Later] 之后把网格按钮改名。
const GridButtonIdPrefix = "picross:level_button_";

// #region 菜单页面定义

/** 主菜单页面定义。 */
export interface MenuPageDefinition {
    /** 主菜单页面描述，控制主菜单页面的基本行为。 */
    description: MenuPageDescription;

    /** 主菜单页面组件，控制主菜单页面的功能。 */
    components: MenuPageComponents;

    /** 主菜单页面事件，在主菜单页面的某些时刻执行函数。 */
    events?: MenuPageEvents;
}

/** 主菜单页面描述。 */
export interface MenuPageDescription {
    /** 主菜单页面归属的页面类型。 */
    readonly type: common.MenuPageType;
}

/** 主菜单页面组件。 */
export interface MenuPageComponents {
    /** 动作栏标题组件，在动作栏标题显示特定内容。 */
    readonly actionbar?: MenuPageActionbar;

    /** 所有按钮组件。应摆放独立的单个按钮。 */
    readonly buttons?: MenuPageButtons[];

    /** 所有按钮网格组件。按钮网格将会从特定位置开始，放置并平铺至多 20 个数字按钮。 */
    readonly buttonGrid?: MenuPageButtonGrid;

    /** 图案预览区域组件。会在场地内放置一个图案预览区域。 */
    readonly figureArea?: MenuPageFigureArea;

    /** 选页条组件。会在场地内放置一个选页条。 */
    readonly pageSelector?: MenuPagePageSelector;

    /** 音乐组件。允许在场地内播放音乐。 */
    readonly music?: MenuPageMusic;
}

/** 主菜单页面事件。 */
export interface MenuPageEvents {
    /** 当所有组件都安放完后，执行的函数。 */
    readonly onPlaced?: (menu: Menu, game: MinecraftPicrossGame) => void;
}

/** 主菜单页面的动作栏标题。 */
export interface MenuPageActionbar {
    /** 待显示的动作栏标题。若为`undefined`则不显示标题。 */
    readonly text: (menu: Menu, game: MinecraftPicrossGame) => minecraft.RawMessage | minecraft.RawMessage[] | undefined;
}

/** 主菜单页面的按钮。 */
export interface MenuPageButtons {
    /** 按钮 ID。 */
    readonly buttonId: string;

    /** 按钮覆盖的判定区大小。单位：格数。不指定时该按钮不可点击（仅作展示）。 */
    readonly buttonSize?: [number, number];

    /** 按钮中心的位置。应指定为相对于主题中心的 XZ 偏移格数。 */
    readonly buttonLocation: [number, number];

    /** 按钮实体生成后执行的函数，可用于初始化实体属性（如开关状态、语言等）。 */
    readonly onSpawn?: (menu: Menu, game: MinecraftPicrossGame, entity: minecraft.Entity) => void;

    /** 触发按钮后执行的函数。不指定时该按钮不可点击（仅作展示）。 */
    readonly onClick?: (menu: Menu, game: MinecraftPicrossGame, entity: minecraft.Entity) => void;
}

/** 主菜单页面的按钮网格。 */
export interface MenuPageButtonGrid {
    /** 按钮数量。
     * @remarks [TODO Later] 目前只支持`15`，未来将支持至多 20 个按钮。
     */
    readonly buttonCount: 15;

    /** 网格区的起始位置。应指定为相对于主题中心的 XZ 偏移格数，且为 XZ 方向上的最小坐标。 */
    readonly gridFrom: [number, number];

    /** 整个网格区所占用的面积，管理器会尝试将按钮在面积内部均匀平铺。
     * @remarks 该参数不考虑按钮本身的大小。
     */
    readonly gridSize: [number, number];

    /** 设定网格按钮的已解决状态。
     * @returns 返回各网格的解决状态。若不指定，则默认为`false`。
     */
    readonly solvedCondition: (menu: Menu, game: MinecraftPicrossGame) => boolean[] | undefined;

    /** 触发按钮后执行的函数。`selectedResult`将返回玩家选择的按钮信息。 */
    readonly onClick: (selectedResult: GridButtonState, menu: Menu, game: MinecraftPicrossGame) => void;
}

/** 主菜单页面的图案预览区。 */
export interface MenuPageFigureArea {
    /** 图案的起始位置。应指定为相对于主题中心的 XZ 偏移格数，且为 XZ 方向上的最小坐标。 */
    readonly figureFrom: [number, number];

    /** 图案区所占用的最大面积。
     * @remarks 小于该面积的图案将放置于图案区中间。
     * @remarks 大于该面积的图案将直接放置，但应注意超出的部分将无法正确重置。
     * @remarks [TODO Later] 目前只支持`[20, 20]`，未来将支持最大达到 30x30 的图案区。
     */
    readonly figureSize: [20, 20];
}

/** 主菜单页面的选页条。 */
export interface MenuPagePageSelector {
    /** 选页条的中心位置。应指定为相对于主题中心的 XZ 偏移格数。 */
    readonly location: [number, number];

    /** 选页条的最大页数。返回值必须指定为`2`-`10`中的一个。 */
    readonly maxPage: (menu: Menu, game: MinecraftPicrossGame) => number;

    /** 选页条选中后执行的函数，并会将已选中的网格按钮设置为第 1 个。`selectedResult`将返回玩家选择的按钮信息。 */
    readonly onClick: (selectedResult: PageSelectorState, menu: Menu, game: MinecraftPicrossGame) => void;
}

/** 主菜单页面的音乐。 */
export interface MenuPageMusic {
    /** 音乐 ID。当玩家进入时，或 UI 发生变更时会更换音乐。 */
    id: string;
}

// #endregion
// #region 菜单页面管理器

/** 一个网格按钮的状态。 */
export interface GridButtonState {
    /** 选中了第几个按钮。 */
    index: number;

    /** 该按钮在按下前，是否为已按下状态。 */
    isPressed: boolean;

    /** 该按钮在按下前，是否为已解决状态。 */
    isSolved: boolean;
}

/** 一个选页条的状态。 */
export interface PageSelectorState {
    /** 选中了第几页。 */
    page: number;

    /** 选页条的最大页数。 */
    maxPage: number;
}

/** 一个带有实体信息的主菜单页面的按钮。 */
interface MenuPageButtonsWithEntity extends MenuPageButtons {
    /** 该按钮对应的实体。在按钮实例化之前不存在。 */
    entity?: minecraft.Entity;
}

/** 代表一个主菜单页面的管理器，控制玩家的交互行为。 */
export class MenuPageManager {
    constructor(game: MinecraftPicrossGame, menu: Menu) {
        this.game = game;
        this.menu = menu;
        this.definition = mainMenu;
    }

    /** 所属的游戏实例。 */
    readonly game: MinecraftPicrossGame;

    /** 菜单。 */
    readonly menu: Menu;

    /** 当前使用的主菜单定义。 */
    private definition: MenuPageDefinition;

    // #region - 放置器

    /** 放置一个主菜单面板定义文件。
     * @param changePage 是否重新加载页面，若为`true`则会重新放置主题地板和选页条，重新播放音乐。默认值为`true`。
     */
    place(definition: MenuPageDefinition = this.definition, changePage: boolean = true) {
        this.definition = definition;

        // 清空原面板
        if (changePage) this.game.themeManager.current.load(0);

        // 动作栏标题
        this.showActionbar();

        // 按钮
        EntityUtils.removeAll({ families: ["picross:button"] });
        this.buttons = definition.components.buttons?.map(button => ({ ...button })) ?? [];
        this.placeButtons();
        this.pressButtonTest();

        // 按钮网格
        EntityUtils.removeAll({ families: ["picross:level_button"] });
        this.gridButtonEntities = [];
        this.placeButtonGrid();
        this.pressButtonGridTest();

        // 图案预览区
        // P.S. 图案预览区初始化时不放置

        // 选页条
        // 仅当重新加载主题时重新放置
        if (changePage) {
            this.pageSelectorEntity = undefined;
            EntityUtils.removeAll({ type: "picross:page" });
            this.placePageSelector();
            this.pressPageSelectorTest();
        }

        // 音乐
        // 仅当重新加载主题时重新播放
        if (changePage) {
            this.playMusic();
            this.playMusicTest();
        }

        // 执行一次完成放置事件
        definition.events?.onPlaced?.(this.menu, this.game);
    }

    // #endregion
    // #region - 动作栏标题

    /** 显示动作栏标题。 */
    showActionbar() {
        // 取消原事件
        gameSystem.unsubscribeTimeline("menuPageActionbar");

        // 如果新的定义没有定义 actionbar 组件，则终止运行
        const actionbar = this.definition.components.actionbar;
        if (!actionbar) return;

        // 显示动作栏标题
        const show = () =>
            PlayerUtils.getAll().forEach(player => {
                const message = actionbar.text(this.menu, this.game);
                if (message === undefined) return;
                player.onScreenDisplay.setActionBar(message);
            });
        show();
        gameSystem.subscribeTimeline("menuPageActionbar", show, 20);
    }

    // #endregion
    // #region - 按钮

    /** 所有的按钮信息。 */
    private buttons: MenuPageButtonsWithEntity[] = [];

    /** 放置所有的按钮。 */
    private placeButtons() {
        this.buttons.forEach(buttonData => {
            const { buttonId: id, buttonLocation, onSpawn } = buttonData;
            const theme = this.game.themeManager.current;
            const location = theme.getOffsetLocation(buttonLocation[0] + 0.5, 1, buttonLocation[1] + 0.5);
            const entity = EntityUtils.add(id, location);
            buttonData.entity = entity;
            onSpawn?.(this.menu, this.game, entity);
        });
    }

    /** 启动玩家按下按钮的检测器。 */
    private pressButtonTest() {
        gameSystem.unsubscribeEvent("playerPressMenuPageButtonTest");
        gameSystem.subscribeEvent("playerPressMenuPageButtonTest", minecraft.world.beforeEvents.playerInteractWithBlock, event => {
            if (!event.isFirstEvent) return;

            // 获取玩家实际和方块交互的位置
            const hitX = event.block.location.x + event.faceLocation.x;
            const hitZ = event.block.location.z + event.faceLocation.z;

            // 如果在所有按钮实体中，检查到玩家的交互点在按钮覆盖区内，则触发事件
            // 这里使用了 for 语句，检查到有按钮符合时立刻终止
            for (const button of this.buttons) {
                const { entity, buttonSize, onClick } = button;
                if (!onClick || !buttonSize) continue;
                if (entity === undefined || !entity.isValid) continue;
                const [width, height] = buttonSize;
                if (Math.abs(hitX - entity.location.x) > width / 2) continue;
                if (Math.abs(hitZ - entity.location.z) > height / 2) continue;

                minecraft.system.run(() => {
                    PlayerUtils.broadcast({ sound: "random.click" });
                    onClick(this.menu, this.game, entity);
                });
                return;
            }
        });
    }

    // #endregion
    // #region - 按钮网格

    /** 当前选中的网格按钮。 */
    gridButtonSelected: number = 1;

    /** 当前的网格按钮实体。 */
    private gridButtonEntities?: minecraft.Entity[];

    /** 放置按钮网格。 */
    private placeButtonGrid() {
        const grid = this.definition.components.buttonGrid;
        if (!grid) return;

        const columns = 5;
        const rows = 3; // 目前固定 15 个（5 列 × 3 行）
        const solved = grid.solvedCondition(this.menu, this.game);
        const theme = this.game.themeManager.current;
        const entities: minecraft.Entity[] = [];
        const [gridFromX, gridFromZ] = grid.gridFrom;
        const [gridSizeX, gridSizeZ] = grid.gridSize;

        for (let level = 1; level <= grid.buttonCount; level++) {
            const index = level - 1;
            const column = index % columns;
            const row = Math.floor(index / columns);
            const x = gridFromX + (column / (columns - 1)) * gridSizeX + 0.5;
            const z = gridFromZ + (row / (rows - 1)) * gridSizeZ + 0.5;
            const entity = EntityUtils.add(`${GridButtonIdPrefix}${level}`, theme.getOffsetLocation(x, 1, z));
            entity.setProperty("picross:pressed", false);
            entity.setProperty("picross:solved", solved?.[index] === true);
            entities.push(entity);
        }
        this.gridButtonEntities = entities;
    }

    /** 启动玩家按下按钮网格中的按钮的检测器。 */
    private pressButtonGridTest() {
        gameSystem.unsubscribeEvent("playerPressMenuPageButtonGridTest");
        gameSystem.subscribeEvent("playerPressMenuPageButtonGridTest", minecraft.world.beforeEvents.playerInteractWithBlock, event => {
            if (!event.isFirstEvent) return;
            const entities = this.gridButtonEntities;
            if (!entities) return;

            const hitX = event.block.location.x + event.faceLocation.x;
            const hitZ = event.block.location.z + event.faceLocation.z;

            for (let index = 0; index < entities.length; index++) {
                const entity = entities[index];
                if (entity === undefined || !entity.isValid) continue;
                if (Math.abs(hitX - entity.location.x) > 1.5) continue;
                if (Math.abs(hitZ - entity.location.z) > 1.5) continue;

                const level = index + 1;
                minecraft.system.run(() => {
                    PlayerUtils.broadcast({ sound: "random.click" });
                    this.setGridButtonClicked(level);
                });
                return;
            }
        });
    }

    /** 将一个特定的网格按钮设置为已按下状态，并触发网格的`onClick`事件。
     * @param index 默认值为当前选中的网格按钮。
     */
    setGridButtonClicked(index: number = this.gridButtonSelected) {
        const entities = this.gridButtonEntities;
        if (!entities || entities.length === 0) return;

        // 越界时落到第一个或最后一个按钮
        index = JSUtils.number.clamp(index, 1, entities.length);
        const target = entities[index - 1];
        if (target === undefined || !target.isValid) return;

        // 记录按下前的状态，再更新按钮外观
        const isPressed = target.getProperty("picross:pressed") === true;
        const isSolved = target.getProperty("picross:solved") === true;
        entities.forEach((entity, entityIndex) => {
            if (entity.isValid) entity.setProperty("picross:pressed", entityIndex === index - 1);
        });
        this.gridButtonSelected = index;

        // 执行网格的 onClick 事件
        this.definition.components.buttonGrid?.onClick({ index, isPressed, isSolved }, this.menu, this.game);
    }

    // #endregion
    // #region - 图案预览区

    /** 展示关卡图案。 */
    showFigure(level: number) {
        const figureArea = this.definition.components.figureArea;
        if (!figureArea) return;

        const { menu, game } = this;
        const levelData = levels[menu.mode][menu.chapter]?.[level - 1];
        if (levelData === undefined) return;

        const theme = game.themeManager.current;

        // 还原上一张图案覆盖的场景（临时结构固定为 20×20，放在图案区起点）
        theme.loadFigureArea(theme.getOffsetLocation(figureArea.figureFrom[0], 0, figureArea.figureFrom[1]));

        const width = levelData.columnClues.length;
        const height = levelData.rowClues.length;
        const offsetX = Math.ceil((figureArea.figureSize[0] - width) / 2);
        const offsetZ = Math.ceil((figureArea.figureSize[1] - height) / 2);
        const from = theme.getOffsetLocation(figureArea.figureFrom[0] + offsetX, 0, figureArea.figureFrom[1] + offsetZ);
        const to = { x: from.x + width - 1, y: from.y, z: from.z + height - 1 };

        const cleared = game.progress.isCleared(menu.mode, menu.chapter, level);

        // 已通关且有图案结构：直接加载这关的图案
        const structureId = levelData.figureStructureId;
        if (cleared && structureId !== undefined) {
            StructureUtils.placeAsync(structureId, from);
            return;
        }

        // 其余情况先铺满格子方块
        BlockUtils.fill({ id: common.CellBlockId, from, to });

        // 未通关：铺满格子方块即可，到此为止
        if (!cleared) return;

        // 已通关但没有图案结构：把答案中应当填涂的格子挖掉
        const answer = PicrossGame.getAnswerFromClue(levelData, 1)[0];
        if (!answer) return;
        for (let row = 0; row < height; row++) {
            const answerRow = answer[row];
            if (answerRow === undefined) continue;
            for (let column = 0; column < width; column++) {
                if (answerRow[column] !== true) continue;
                BlockUtils.set({ id: "minecraft:air", location: { x: from.x + column, y: from.y, z: from.z + row } });
            }
        }
    }

    // #endregion
    // #region - 选页条

    /** 选页条实体。 */
    private pageSelectorEntity?: minecraft.Entity;

    /** 放置所有的按钮。 */
    private placePageSelector() {
        const pageSelector = this.definition.components.pageSelector;
        if (!pageSelector) return;
        const { location: pageSelectorLocation, maxPage: getMaxPage } = pageSelector;
        const maxPage = getMaxPage(this.menu, this.game);
        if (maxPage < 2 || maxPage > 10) return;

        const theme = this.game.themeManager.current;
        const location = theme.getOffsetLocation(pageSelectorLocation[0], 1, pageSelectorLocation[1]);

        this.pageSelectorEntity = EntityUtils.add("picross:page", location, "overworld");
        this.pageSelectorEntity.setProperty("picross:max_page", maxPage);
        this.pageSelectorEntity.setProperty("picross:current_page", this.menu.chapter);
    }

    /** 启动玩家按下选页条的检测器。 */
    private pressPageSelectorTest() {
        if (!this.definition.components.pageSelector) return;

        gameSystem.unsubscribeEvent("playerPressPageSelectorTest");
        gameSystem.subscribeEvent("playerPressPageSelectorTest", minecraft.world.beforeEvents.playerInteractWithBlock, event => {
            if (!event.isFirstEvent) return;

            const pageSelector = this.definition.components.pageSelector;
            const pageBar = this.pageSelectorEntity;
            if (!pageSelector || !pageBar || !pageBar.isValid) return;

            const hitX = event.block.location.x + event.faceLocation.x;
            const hitZ = event.block.location.z + event.faceLocation.z;

            // 选页条由「左箭头 + 各页数字 + 右箭头」组成，每个元素占 2 格，整体以实体为中心
            if (Math.abs(hitZ - pageBar.location.z) > 1) return;
            const maxPage = pageBar.getProperty("picross:max_page") as number;
            const currentPage = pageBar.getProperty("picross:current_page") as number;
            const slot = Math.round((hitX - pageBar.location.x) / 2 + (maxPage + 1) / 2);
            if (slot < 0 || slot > maxPage + 1) return;

            // 两端是箭头，中间的数字直接就是页数
            const targetPage = slot === 0 ? currentPage - 1 : slot === maxPage + 1 ? currentPage + 1 : slot;
            const page = Math.min(maxPage, Math.max(1, targetPage));
            if (page === currentPage) return;

            minecraft.system.run(() => {
                this.pageSelectorEntity?.setProperty("picross:current_page", page);
                PlayerUtils.broadcast({ sound: "random.click" });
                pageSelector.onClick({ page, maxPage }, this.menu, this.game);
                this.gridButtonSelected = 1;
                this.place(this.definition, false);
            });
        });
    }

    // #endregion
    // #region - 音乐

    /** 对玩家播放音乐，如果不指定玩家则对所有玩家播放音乐。 */
    private playMusic(player?: minecraft.Player) {
        if (!player) PlayerUtils.getAll().forEach(player => player.stopMusic());
        else player.stopMusic();

        const music = this.definition.components.music;
        if (!music) return;

        if (!player) {
            PlayerUtils.getAll().forEach(player => player.playMusic(music.id, { loop: true, fade: 1 }));
            return;
        }
        player.playMusic(music.id, { loop: true, fade: 1 });
    }

    /** 当玩家进入游戏时，对玩家播放音乐。 */
    private playMusicTest() {
        gameSystem.subscribeEvent("playerPlayMusicTest", minecraft.world.afterEvents.playerSpawn, event => {
            const { player, initialSpawn } = event;
            if (!initialSpawn) return;
            this.playMusic(player);
        });
    }

    // #endregion
}

// #endregion
