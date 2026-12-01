// *-*-*-*-*-*-* 进度 *-*-*-*-*-*-*
// 记录地图当前的进度。

import type { Mode } from "../constants";

export const progress: Record<Mode, boolean[][]> = {
    main: [],
    gap: [],
    shuffle: [],
    wideClue: [],
    radar: [],
    mosaic: [],
    picross1Normal: [],
    picross1Hard: [],
    picross1Gap: [],
    picross1Shuffle: [],
};
