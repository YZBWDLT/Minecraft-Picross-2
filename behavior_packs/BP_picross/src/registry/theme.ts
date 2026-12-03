// *-*-*-*-*-*-* 主题 *-*-*-*-*-*-*
// 包含地图中的多项主题的设定。

import type { ThemeData } from "../system/theme";

// 下面的 themes 是一个主题的注册表。其中键名是主题的 ID，应用在设置和翻译中。
// 请务必在语言文件添加对应的键名，格式为`theme.(ID)`。

/** 所有的主题。 */
export const themes: Record<string, ThemeData> = {
    /** 淘金热。
     * @remarks 该主题作为默认值使用，若需要更改 ID，请务必更改脚本中全部涉及到此处的 ID！
     */
    goldRush: {
        structureId: "picross:map_goldrush",
        structureLocation: { x: -31, y: -43, z: -31 },
        boardCenter: { x: 0, y: -41, z: 0 },
        range: { from: { x: -28, y: -41, z: -28 }, to: { x: 28, y: -10, z: 28 } },
    },
};
