// *-*-*-*-*-*-* 进度 *-*-*-*-*-*-*
// 记录地图当前的进度，并负责把它存进世界、从世界读回来。

import { world } from "@minecraft/server";
import type { Mode } from "./common";
import { levels } from "../registry/levels";
import type { MinecraftPicrossGame } from "./game";

/** 从关卡注册表派生一份全未通关的默认进度表。 */
function createProgress(): Record<Mode, boolean[][]> {
    const result = {} as Record<Mode, boolean[][]>;
    for (const mode of Object.keys(levels) as Mode[]) {
        result[mode] = levels[mode].map(chapter => chapter.map(() => false));
    }
    return result;
}

/** 把存档里的一章合并到默认的一章上。
 * @remarks
 * 当默认进度的数组长度与已保存关卡不一致时，会进行数据丢弃或补充：
 * - 当默认大于保存时，默认多出来的关卡标记为未通关；
 * - 当默认小于保存时，保存多出来的关卡直接丢弃。
 */
function mergeChapter(saved: readonly boolean[] | undefined, defaults: readonly boolean[]): boolean[] {
    return defaults.map((value, index) => saved?.[index] ?? value);
}

/** 地图当前的进度，以及它的存取。 */
export class Progress {
    constructor(game: MinecraftPicrossGame) {
        this.load();
        this.game = game;
    }

    /** 所属的游戏实例。 */
    readonly game: MinecraftPicrossGame;

    // #region - 通关记录

    /** 各模式的章节进度表，形状与 levels 严格对应。
     * @remarks 第 1 层是章节，第 2 层是章节内的关卡，索引均从 0 起。
     */
    readonly cleared: Record<Mode, boolean[][]> = createProgress();

    /** 某关是否已通关。 */
    isCleared(mode: Mode, chapter: number, level: number): boolean {
        return this.cleared[mode][chapter]?.[level - 1] === true;
    }

    /** 标记某关已通关，并立刻存档。 */
    markCleared(mode: Mode, chapter: number, level: number): void {
        this.setCleared(mode, chapter, level, true);
    }

    /** 设置某关的通关状态，并立刻存档。 */
    setCleared(mode: Mode, chapter: number, level: number, cleared: boolean): void {
        const chapterCleared = this.cleared[mode][chapter];
        if (chapterCleared?.[level - 1] === undefined) return; // 防止保存到不存在的关卡
        chapterCleared[level - 1] = cleared;
        this.save();
    }

    // #endregion
    // #region - 存储

    /** 把进度写进世界。 */
    save(): void {
        world.setDynamicProperty("picross:progress", JSON.stringify(this.cleared));
    }

    /** 从世界读回进度。没有存档时保持派生出来的默认值。 */
    load(): void {
        const raw = world.getDynamicProperty("picross:progress") as string | undefined;
        if (raw === undefined) return;

        let saved: Partial<Record<Mode, boolean[][]>>;
        try {
            saved = JSON.parse(raw) as Partial<Record<Mode, boolean[][]>>;
        } catch {
            return;
        }

        for (const mode of Object.keys(this.cleared) as Mode[]) {
            this.cleared[mode] = this.cleared[mode].map((chapter, index) => mergeChapter(saved[mode]?.[index], chapter));
        }
    }

    // #endregion
}
