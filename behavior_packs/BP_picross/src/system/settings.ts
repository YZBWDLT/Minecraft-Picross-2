// *-*-*-*-*-*-* 设置 *-*-*-*-*-*-*
// 动画时长、镜头高度与场地主题。这里只放可调的值，不含任何逻辑。

import { Player, world } from "@minecraft/server";
import { AllowBreakBlock, AllowInteract, SettingsId } from "../constants";
import { CustomForm, MessageBox } from "../lib/form";
import { EntityUtils } from "../lib";
import { PicrossGame } from "./picross";

// ===== 设置 =====

/** 动画设置。 */
export interface AnimationSettings {
    /** 是否启用动画。关闭后开场直接铺盘，退场直接重置场地。 */
    enabled: boolean;

    /** 玩家镜头淡入黑屏的时长。单位：秒。 */
    playerCameraFadeInTime: number;

    /** 玩家镜头持续黑屏的时长，在黑屏时会传送玩家、设置玩家的镜头在面板正上方。单位：秒。 */
    playerCameraHoldTime: number;

    /** 玩家镜头淡出黑屏的时长。单位：秒。 */
    playerCameraFadeOutTime: number;

    /** 开场与结束动画中，面板逐层显现或消除的时长。单位：秒。 */
    showCellAnimationTime: number;

    /** 开场动画中，面板显现后停留的时长。单位：秒。 */
    holdCellTime: number;

    /** 结束动画中，面板消除阶段的停留时长。单位：秒。
     * @description 前 `showCellAnimationTime` 秒用于逐层消除，剩下的时间只是等着，
     * 所以这个值小于 `showCellAnimationTime` 时会自动对齐后者。
     */
    holdEraseTime: number;

    /** 结束动画中，图案显示后停留的时长。单位：秒。 */
    holdFigureTime: number;

    /** 俯视镜头的最大高度。 */
    cameraMaxHeight: number;

    /** 俯视镜头的最低高度。 */
    cameraMinHeight: number;
}

interface ThemeSettings {
    /** 当前正在使用的主题 ID。 */
    id: string;
}

/** 游戏设置。 */
export class Settings {
    /** 动画设置。 */
    animation: AnimationSettings = {
        enabled: true,
        playerCameraFadeInTime: 0.25,
        playerCameraHoldTime: 0.5,
        playerCameraFadeOutTime: 0.25,
        showCellAnimationTime: 1,
        holdCellTime: 2,
        holdEraseTime: 4,
        holdFigureTime: 8,
        cameraMaxHeight: 35,
        cameraMinHeight: 8,
    };

    /** 主题设置。 */
    theme: ThemeSettings = {
        id: "goldRush",
    };
}

/** 当前使用的设置。 */
export const settings = new Settings();

/** 动画设置的默认值。教程等需要固定节奏的地方会绕过玩家的设置直接使用它。 */
export const defaultAnimationSettings = new Settings().animation;

// ===== 当前关卡 =====

/** 当前正在进行的关卡。 */
let currentPuzzleProvider: (() => PicrossGame | undefined) | undefined;

/** 向设置模块注册当前正在进行的关卡。 */
export function setCurrentPuzzleProvider(provider: () => PicrossGame | undefined) {
    currentPuzzleProvider = provider;
}

/** 获取当前正在进行的关卡所用的数织实例。不在关卡中时返回`undefined`。 */
function getCurrentPuzzle(): PicrossGame | undefined {
    return currentPuzzleProvider?.();
}

// ===== 监听玩家使用设置物品 =====

world.afterEvents.itemUse.subscribe(event => {
    const { itemStack, source: player } = event;
    if (itemStack.typeId !== SettingsId) return;
    showSettings(player);
});

function showSettings(player: Player) {
    const mainForm = new CustomForm(player, "开发者设置", "action");
    mainForm
        .button("破坏交互权限", () => {
            mainForm.close();
            permissionForm.show();
        })
        .button("场景切换", () => {
            mainForm.close();
            themeForm.show();
        })
        .button("谜题状态检查", () => {
            mainForm.close();
            puzzleForm.show();
        })
        .button("页面实体切页", () => {
            mainForm.close();
            changePageForm.show();
        })
        .show();

    const permissionForm = new CustomForm(player, "破坏交互权限", "modal");
    const playerCanBreakBlock = player.hasTag(AllowBreakBlock);
    const playerCanInteract = player.hasTag(AllowInteract);
    permissionForm
        .toggle(
            "允许破坏方块",
            value => {
                if (value) player.addTag(AllowBreakBlock);
                else player.removeTag(AllowBreakBlock);
            },
            { default: playerCanBreakBlock },
        )
        .toggle(
            "允许交互",
            value => {
                if (value) player.addTag(AllowInteract);
                else player.removeTag(AllowInteract);
            },
            { default: playerCanInteract },
        );

    const themeForm = new CustomForm(player, "场景切换", "action");
    themeForm.button("淘金热", () => {});

    const puzzleForm = new CustomForm(player, "谜题状态检查", "action");
    const puzzle = getCurrentPuzzle();
    if (puzzle === undefined) {
        puzzleForm.label("当前没有正在进行的关卡。");
    } else {
        let unique = false;
        let answer: boolean[][] | undefined;
        try {
            // 游戏实例上的线索是只读的，取答案时摊成一份普通定义给它
            const definition = { rowClues: [...puzzle.rowClues], columnClues: [...puzzle.columnClues] };
            unique = puzzle.hasUniqueSolution();
            if (unique) answer = PicrossGame.getAnswerFromClue(definition);
        } catch {
            unique = false;
        }

        // 实心用 ■，空格用 □，一行一个字符串
        const rows = (answer ?? []).map(row => row.map(filled => (filled ? "■" : "□")).join(""));
        puzzleForm
            .label(`是否存在唯一解：${unique ? "是" : "否"}`)
            .label(`本关的解：${answer === undefined ? "—" : `\n${rows.join("\n")}`}`);
    }

    const changePageForm = new CustomForm(player, "页面实体切页", "modal");
    changePageForm
        .slider(
            "Max Pages",
            currentPage => {
                const pageEntities = EntityUtils.get("overworld", { type: "picross:page" });
                pageEntities.forEach(pageEntity => {
                    pageEntity.setProperty("picross:max_page", currentPage);
                });
            },
            2,
            10,
            { step: 1 },
        )
        .slider(
            "Current Page",
            currentPage => {
                const pageEntities = EntityUtils.get("overworld", { type: "picross:page" });
                pageEntities.forEach(pageEntity => {
                    pageEntity.setProperty("picross:current_page", currentPage);
                });
            },
            1,
            10,
            { step: 1 },
        );
}
