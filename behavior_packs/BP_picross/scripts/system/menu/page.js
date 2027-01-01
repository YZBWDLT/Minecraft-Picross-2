// *-*-*-*-*-*-* 主菜单页面 *-*-*-*-*-*-*
// 控制主菜单的所有页面的操控逻辑。
import * as minecraft from "@minecraft/server";
import * as common from "../common";
import { BlockUtils, EntityUtils, gameSystem, JSUtils, PlayerUtils, StructureUtils } from "../../lib";
import { levels } from "../../registry/level";
import { mainMenu } from "../../registry/menuPage";
import { PicrossGame } from "../picross";
/** 网格按钮的前缀。 */
// [TODO Later] 之后把网格按钮改名。
const GridButtonIdPrefix = "picross:level_button_";
/** 代表一个主菜单页面的管理器，控制玩家的交互行为。 */
export class MenuPageManager {
    constructor(game, menu) {
        this.game = game;
        this.menu = menu;
        this.definition = mainMenu;
    }
    /** 所属的游戏实例。 */
    game;
    /** 菜单。 */
    menu;
    /** 当前使用的主菜单定义。 */
    definition;
    // #region - 放置器
    /** 放置一个主菜单面板定义文件。
     * @param changePage 是否重新加载页面，若为`true`则会重新放置主题地板和选页条，重新播放音乐。默认值为`true`。
     */
    place(definition = this.definition, changePage = true) {
        this.definition = definition;
        // 清空原面板
        if (changePage)
            this.game.themeManager.current.load(0);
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
        if (!actionbar)
            return;
        // 显示动作栏标题
        const show = () => PlayerUtils.getAll().forEach(player => {
            const message = actionbar.text(this.menu, this.game);
            if (message === undefined)
                return;
            player.onScreenDisplay.setActionBar(message);
        });
        show();
        gameSystem.subscribeTimeline("menuPageActionbar", show, 20);
    }
    // #endregion
    // #region - 按钮
    /** 所有的按钮信息。 */
    buttons = [];
    /** 放置所有的按钮。 */
    placeButtons() {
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
    pressButtonTest() {
        gameSystem.unsubscribeEvent("playerPressMenuPageButtonTest");
        gameSystem.subscribeEvent("playerPressMenuPageButtonTest", minecraft.world.beforeEvents.playerInteractWithBlock, event => {
            if (!event.isFirstEvent)
                return;
            // 获取玩家实际和方块交互的位置
            const hitX = event.block.location.x + event.faceLocation.x;
            const hitZ = event.block.location.z + event.faceLocation.z;
            // 如果在所有按钮实体中，检查到玩家的交互点在按钮覆盖区内，则触发事件
            // 这里使用了 for 语句，检查到有按钮符合时立刻终止
            for (const button of this.buttons) {
                const { entity, buttonSize, onClick } = button;
                if (!onClick || !buttonSize)
                    continue;
                if (entity === undefined || !entity.isValid)
                    continue;
                const [width, height] = buttonSize;
                if (Math.abs(hitX - entity.location.x) > width / 2)
                    continue;
                if (Math.abs(hitZ - entity.location.z) > height / 2)
                    continue;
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
    gridButtonSelected = 1;
    /** 当前的网格按钮实体。 */
    gridButtonEntities;
    /** 放置按钮网格。 */
    placeButtonGrid() {
        const grid = this.definition.components.buttonGrid;
        if (!grid)
            return;
        const columns = 5;
        const rows = 3; // 目前固定 15 个（5 列 × 3 行）
        const solved = grid.solvedCondition(this.menu, this.game);
        const theme = this.game.themeManager.current;
        const entities = [];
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
    pressButtonGridTest() {
        gameSystem.unsubscribeEvent("playerPressMenuPageButtonGridTest");
        gameSystem.subscribeEvent("playerPressMenuPageButtonGridTest", minecraft.world.beforeEvents.playerInteractWithBlock, event => {
            if (!event.isFirstEvent)
                return;
            const entities = this.gridButtonEntities;
            if (!entities)
                return;
            const hitX = event.block.location.x + event.faceLocation.x;
            const hitZ = event.block.location.z + event.faceLocation.z;
            for (let index = 0; index < entities.length; index++) {
                const entity = entities[index];
                if (entity === undefined || !entity.isValid)
                    continue;
                if (Math.abs(hitX - entity.location.x) > 1.5)
                    continue;
                if (Math.abs(hitZ - entity.location.z) > 1.5)
                    continue;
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
    setGridButtonClicked(index = this.gridButtonSelected) {
        const entities = this.gridButtonEntities;
        if (!entities || entities.length === 0)
            return;
        // 越界时落到第一个或最后一个按钮
        index = JSUtils.number.clamp(index, 1, entities.length);
        const target = entities[index - 1];
        if (target === undefined || !target.isValid)
            return;
        // 记录按下前的状态，再更新按钮外观
        const isPressed = target.getProperty("picross:pressed") === true;
        const isSolved = target.getProperty("picross:solved") === true;
        entities.forEach((entity, entityIndex) => {
            if (entity.isValid)
                entity.setProperty("picross:pressed", entityIndex === index - 1);
        });
        this.gridButtonSelected = index;
        // 执行网格的 onClick 事件
        this.definition.components.buttonGrid?.onClick({ index, isPressed, isSolved }, this.menu, this.game);
    }
    // #endregion
    // #region - 图案预览区
    /** 展示关卡图案。 */
    showFigure(level) {
        const figureArea = this.definition.components.figureArea;
        if (!figureArea)
            return;
        const { menu, game } = this;
        const levelData = levels[menu.mode][menu.chapter]?.[level - 1];
        if (levelData === undefined)
            return;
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
        if (!cleared)
            return;
        // 已通关但没有图案结构：把答案中应当填涂的格子挖掉
        const answer = PicrossGame.getAnswerFromClue(levelData, 1)[0];
        if (!answer)
            return;
        for (let row = 0; row < height; row++) {
            const answerRow = answer[row];
            if (answerRow === undefined)
                continue;
            for (let column = 0; column < width; column++) {
                if (answerRow[column] !== true)
                    continue;
                BlockUtils.set({ id: "minecraft:air", location: { x: from.x + column, y: from.y, z: from.z + row } });
            }
        }
    }
    // #endregion
    // #region - 选页条
    /** 选页条实体。 */
    pageSelectorEntity;
    /** 放置所有的按钮。 */
    placePageSelector() {
        const pageSelector = this.definition.components.pageSelector;
        if (!pageSelector)
            return;
        const { location: pageSelectorLocation, maxPage: getMaxPage } = pageSelector;
        const maxPage = getMaxPage(this.menu, this.game);
        if (maxPage < 2 || maxPage > 10)
            return;
        const theme = this.game.themeManager.current;
        const location = theme.getOffsetLocation(pageSelectorLocation[0], 1, pageSelectorLocation[1]);
        this.pageSelectorEntity = EntityUtils.add("picross:page", location, "overworld");
        this.pageSelectorEntity.setProperty("picross:max_page", maxPage);
        this.pageSelectorEntity.setProperty("picross:current_page", this.menu.chapter);
    }
    /** 启动玩家按下选页条的检测器。 */
    pressPageSelectorTest() {
        if (!this.definition.components.pageSelector)
            return;
        gameSystem.unsubscribeEvent("playerPressPageSelectorTest");
        gameSystem.subscribeEvent("playerPressPageSelectorTest", minecraft.world.beforeEvents.playerInteractWithBlock, event => {
            if (!event.isFirstEvent)
                return;
            const pageSelector = this.definition.components.pageSelector;
            const pageBar = this.pageSelectorEntity;
            if (!pageSelector || !pageBar || !pageBar.isValid)
                return;
            const hitX = event.block.location.x + event.faceLocation.x;
            const hitZ = event.block.location.z + event.faceLocation.z;
            // 选页条由「左箭头 + 各页数字 + 右箭头」组成，每个元素占 2 格，整体以实体为中心
            if (Math.abs(hitZ - pageBar.location.z) > 1)
                return;
            const maxPage = pageBar.getProperty("picross:max_page");
            const currentPage = pageBar.getProperty("picross:current_page");
            const slot = Math.round((hitX - pageBar.location.x) / 2 + (maxPage + 1) / 2);
            if (slot < 0 || slot > maxPage + 1)
                return;
            // 两端是箭头，中间的数字直接就是页数
            const targetPage = slot === 0 ? currentPage - 1 : slot === maxPage + 1 ? currentPage + 1 : slot;
            const page = Math.min(maxPage, Math.max(1, targetPage));
            if (page === currentPage)
                return;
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
    playMusic(player) {
        if (!player)
            PlayerUtils.getAll().forEach(player => player.stopMusic());
        else
            player.stopMusic();
        const music = this.definition.components.music;
        if (!music)
            return;
        if (!player) {
            PlayerUtils.getAll().forEach(player => player.playMusic(music.id, { loop: true, fade: 1 }));
            return;
        }
        player.playMusic(music.id, { loop: true, fade: 1 });
    }
    /** 当玩家进入游戏时，对玩家播放音乐。 */
    playMusicTest() {
        gameSystem.subscribeEvent("playerPlayMusicTest", minecraft.world.afterEvents.playerSpawn, event => {
            const { player, initialSpawn } = event;
            if (!initialSpawn)
                return;
            this.playMusic(player);
        });
    }
}
// #endregion
