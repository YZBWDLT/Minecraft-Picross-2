// *-*-*-*-*-*-* 主题 *-*-*-*-*-*-*
// 当前主题的运行时状态与结构加载。

import * as minecraft from "@minecraft/server";
import * as lib from "../lib";
import { themes } from "../registry/theme";
import { figureArea } from "../constants";

/** 默认主题的 ID。 */
const DefaultThemeId = "goldRush";

/** 表示一个数织场地的主题设定。 */
export interface ThemeData {
    /** 待加载的结构 ID。 */
    readonly structureId: string;

    /** 结构加载的位置。 */
    readonly structureLocation: minecraft.Vector3;

    /** 面板的中心位置。它也同时决定允许放置格子方块的高度和初始状态下放置线索方块的高度。 */
    readonly boardCenter: minecraft.Vector3;

    /** 允许玩家活动的范围。 */
    readonly range: { from: minecraft.Vector3; to: minecraft.Vector3 };
}

export class Theme {
    constructor(id: string, data: ThemeData) {
        this.id = id;
        this.structureId = data.structureId;
        this.structureLocation = data.structureLocation;
        this.boardCenter = data.boardCenter;
        this.range = data.range;
    }

    /** 主题的 ID。 */
    readonly id: string;

    /** 待加载的结构 ID。 */
    readonly structureId: string;

    /** 结构加载的位置。 */
    readonly structureLocation: minecraft.Vector3;

    /** 整片区域的中心位置。它也同时决定允许放置格子方块的高度和初始状态下放置线索方块的高度。 */
    readonly boardCenter: minecraft.Vector3;

    /** 允许玩家活动的范围。 */
    readonly range: { from: minecraft.Vector3; to: minecraft.Vector3 };

    // ===== 通用 =====

    /** 通过坐标偏移获取在世界中的实际位置。
     * @remarks 考虑到不同的主题的加载位置不同，面板位置也不尽相同，因此主程序中不能用一个固定的绝对坐标，而必须使用这个方法。
     */
    getOffsetLocation(x: number, y: number, z: number): minecraft.Vector3 {
        const { x: boardCenterX, y: boardCenterY, z: boardCenterZ } = this.boardCenter;
        return { x: x + boardCenterX, y: y + boardCenterY, z: z + boardCenterZ };
    }

    // ===== 结构 =====

    /** 加载主题所对应的结构。 */
    load(animationSeconds = 1) {
        return lib.StructureUtils.placeAsync(this.structureId, this.structureLocation, {
            animationMode: minecraft.StructureAnimationMode.Layers,
            animationSeconds,
        });
    }

    /** 临时图画区域的固定范围（20×20），按面板中心的偏移表示。 */
    private getFigureAreaRange() {
        return { from: this.getOffsetLocation(-10, 0, -20), to: this.getOffsetLocation(9, 0, -1) };
    }

    /** 加载主题结构，并保存临时图画区域的背景。 */
    async loadAndSaveFigureArea() {
        await this.load();
        await minecraft.system.waitTicks(1);
        const { from, to } = this.getFigureAreaRange();
        lib.StructureUtils.add(figureArea, lib.DimensionUtils.getOverworld(), from, to, { includeEntities: false });
    }

    /** 加载临时图画区域的背景。 */
    loadFigureArea() {
        lib.StructureUtils.placeAsync(figureArea, this.getFigureAreaRange().from);
    }

    // ===== 主题设置 =====

    /** 设置当前主题，并保存到`theme`。 */
    static setCurrent(themeId: string): void {
        const data = themes[themeId];
        if (data === undefined) return; // 如果给定主题不存在，则继续使用当前主题
        minecraft.world.setDynamicProperty("picross:themeId", themeId);
        theme = new Theme(themeId, data);
    }

    /** 获取当前正在使用的主题。 */
    static getCurrent(): Theme {
        const savedId = minecraft.world.getDynamicProperty("picross:themeId") as string | undefined;
        // 未设定过主题、或设定过的主题已不存在时，使用默认主题
        const id = savedId !== undefined && themes[savedId] !== undefined ? savedId : DefaultThemeId;
        return new Theme(id, themes[id] as ThemeData);
    }
}

/** 当前正在使用的主题。 */
export let theme: Theme;

minecraft.world.afterEvents.worldLoad.subscribe(event => {
    theme = Theme.getCurrent();
});
