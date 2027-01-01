// *-*-*-*-*-*-* 公共定义 *-*-*-*-*-*-*
// 在其他代码中的常用方法和变量。
// ===== 物品与方块 ID =====
/** 格子方块 ID。 */
export const CellBlockId = "picross:cell_block";
/** 标记的格子方块 ID。 */
export const CellMarkedBlockId = "picross:marked_cell_block";
/** 锁定标记的格子方块 ID。 */
export const CellLockedBlockId = "picross:locked_cell_block";
/** 铅笔 ID。 */
export const PencilId = "picross:pencil";
/** 橡皮 ID。 */
export const EraserId = "picross:eraser";
/** 铅笔和橡皮 ID。 */
export const PencilAndEraserId = "picross:pencil_and_eraser";
/** 望远镜 ID。 */
export const BinocularsId = "picross:binoculars";
/** 正确性检查 ID。 */
export const CheckAnswerId = "picross:check_answer";
/** 保存面板 ID。 */
export const SaveLevelId = "picross:save_level";
/** 加载面板 ID。 */
export const LoadLevelId = "picross:load_level";
/** 退出关卡 ID。 */
export const QuitLevelId = "picross:quit_level";
/** 设置 ID。 */
export const SettingsId = "picross:settings";
/** 线索方块的标签。 */
export const ClueTag = "picross:clue";
// ===== 游戏模式定义 =====
export var Mode;
(function (Mode) {
    /** 主线关卡。 */
    Mode["Main"] = "main";
    /** 迷你游戏 - 间隔模式。 */
    Mode["Gap"] = "gap";
    /** 迷你游戏 - 打乱模式。 */
    Mode["Shuffle"] = "shuffle";
    /** 迷你游戏 - 宽数字模式。 */
    Mode["WideClue"] = "wideClue";
    /** 迷你游戏 - 雷达模式。 */
    Mode["Radar"] = "radar";
    /** 拼图模式。 */
    Mode["Mosaic"] = "mosaic";
    /** 1 代普通关卡。 */
    Mode["Picross1Normal"] = "picross1Normal";
    /** 1 代困难关卡。 */
    Mode["Picross1Hard"] = "picross1Hard";
    /** 1 代间隔模式。 */
    Mode["Picross1Gap"] = "picross1Gap";
    /** 1 代打乱模式。 */
    Mode["Picross1Shuffle"] = "picross1Shuffle";
})(Mode || (Mode = {}));
// ===== 主菜单页面定义 =====
/** 菜单页面类型。 */
export var MenuPageType;
(function (MenuPageType) {
    /** 主菜单。 */
    MenuPageType["MainMenu"] = "mainMenu";
    /** 选关页面。 */
    MenuPageType["ChooseLevel"] = "chooseLevel";
    /** 自定义关卡。 */
    MenuPageType["CustomLevel"] = "customLevel";
    /** 设置。 */
    MenuPageType["Settings"] = "settings";
    /** 主题。 */
    MenuPageType["Theme"] = "theme";
})(MenuPageType || (MenuPageType = {}));
// ===== 结构 ID =====
/** 选关菜单图案的临时区域结构 ID。该结构在地图初始化时、或切换主题时重置。
 * 当需要加载更小的图案时，可以通过加载此 ID 的结构防止残留大片空气，导致不自然的问题发生。
 */
export const FigureArea = "picross:figure_area_temp";
/** 重置场地的临时区域结构 ID。该结构在地图初始化时、或切换主题时重置，在重置场地时加载。 */
export const MainArea = "picross:main_area_temp";
// ===== 允许使用的物品 ID =====
/** 允许使用的物品 ID。 */
export const AllowedItems = [
    CellBlockId,
    PencilId,
    EraserId,
    PencilAndEraserId,
    CheckAnswerId,
    SaveLevelId,
    LoadLevelId,
    QuitLevelId,
    SettingsId,
];
// ===== 开发者标签 =====
/** 开发者标签：允许破坏方块。 */
export const AllowBreakBlock = "picross:allowBreakBlock";
/** 开发者标签：允许交互。 */
export const AllowInteract = "picross:allowInteract";
