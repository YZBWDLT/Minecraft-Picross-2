// *-*-*-*-*-*-* 主题 *-*-*-*-*-*-*
// 当前主题的运行时状态与结构加载。
import * as minecraft from "@minecraft/server";
import * as lib from "../lib";
import { themes } from "../registry/theme";
import { FigureArea, MainArea } from "./common";
export class Theme {
    constructor(game, id, data) {
        this.id = id;
        this.structureId = data.structureId;
        this.structureLocation = data.structureLocation;
        this.boardCenter = data.boardCenter;
        this.range = data.range;
        this.game = game;
    }
    /** 所属的游戏实例。 */
    game;
    /** 主题的 ID。 */
    id;
    /** 待加载的结构 ID。 */
    structureId;
    /** 结构加载的位置。 */
    structureLocation;
    /** 整片区域的中心位置。它也同时决定允许放置格子方块的高度和初始状态下放置线索方块的高度。 */
    boardCenter;
    /** 允许玩家活动的范围。 */
    range;
    // #region - 通用
    /** 通过坐标偏移获取在世界中的实际位置。
     * @remarks 考虑到不同的主题的加载位置不同，面板位置也不尽相同，因此主程序中不能用一个固定的绝对坐标，而必须使用这个方法。
     */
    getOffsetLocation(x, y, z) {
        const { x: boardCenterX, y: boardCenterY, z: boardCenterZ } = this.boardCenter;
        return { x: x + boardCenterX, y: y + boardCenterY, z: z + boardCenterZ };
    }
    // #endregion
    // #region - 结构
    /** 重置场地区域的固定范围（45x45），按面板中心的偏移表示。 */
    getMainAreaRange() {
        return { from: this.getOffsetLocation(-22, -2, -22), to: this.getOffsetLocation(22, 2, 22) };
    }
    /** 临时图画区域的固定范围（20×20），按面板中心的偏移表示。 */
    getFigureAreaRange() {
        return { from: this.getOffsetLocation(-10, 0, -20), to: this.getOffsetLocation(9, 0, -1) };
    }
    /** 加载完整的主题结构，并保存临时图画区域的背景。 */
    async loadFull() {
        // 加载完整的场地
        await lib.StructureUtils.placeAsync(this.structureId, this.structureLocation, {
            animationMode: minecraft.StructureAnimationMode.Layers,
            animationSeconds: 2,
        });
        // 保存临时结构
        await minecraft.system.waitTicks(1);
        lib.StructureUtils.add(FigureArea, lib.DimensionUtils.getOverworld(), this.getFigureAreaRange().from, this.getFigureAreaRange().to, { includeEntities: false });
        lib.StructureUtils.add(MainArea, lib.DimensionUtils.getOverworld(), this.getMainAreaRange().from, this.getMainAreaRange().to, {
            includeEntities: false,
        });
    }
    /** 加载主题所对应的结构。 */
    load(animationSeconds = 0.5) {
        return lib.StructureUtils.placeAsync(MainArea, this.getMainAreaRange().from, {
            animationMode: minecraft.StructureAnimationMode.Layers,
            animationSeconds,
        });
    }
    /** 加载临时图画区域的背景。 */
    loadFigureArea() {
        lib.StructureUtils.placeAsync(FigureArea, this.getFigureAreaRange().from);
    }
}
// #endregion
// #region 主题管理器
/** 默认主题的 ID。 */
const DefaultThemeId = "goldRush";
/** 代表一个主题管理器，用于管理所有的主题。 */
export class ThemeManager {
    constructor(game) {
        this.game = game;
        Object.entries(themes).forEach(([themeId, themeData]) => {
            this.allThemes.set(themeId, new Theme(game, themeId, themeData));
        });
        // 加载已保存的主题
        this.current = this.set(minecraft.world.getDynamicProperty("picross:themeId") ?? DefaultThemeId);
    }
    /** 所属的游戏实例。 */
    game;
    /** 当前正在应用的主题。 */
    current;
    // #region - 主题列表
    /** 所有的主题。 */
    allThemes = new Map();
    /** 获取特定 ID 的主题，若 ID 无效则回退到默认值。 */
    get(id) {
        return this.allThemes.get(id) ?? this.allThemes.get(DefaultThemeId);
    }
    /** 设置当前使用的主题，并保存到游戏实例。 */
    set(id) {
        const theme = this.get(id);
        this.current = theme;
        // 保存到世界属性
        minecraft.world.setDynamicProperty("picross:themeId", theme.id);
        return theme;
    }
}
