// *-*-*-*-*-*-* 游戏核心 *-*-*-*-*-*-*
// 控制游戏的主体结构的运行。所有 Minecraft Picross 2 的变量都可以在游戏核心中找到。

import * as minecraft from "@minecraft/server";
import * as lib from "../lib";
import { Progress } from "./progress";
import { ThemeManager } from "./theme";
import { Menu } from "./menu";
import { DeveloperSettings, Settings } from "./settings";
import { AnimationManager } from "./animation";

// #region 临时代码

/** 代表一个 Minecraft Picross 2 的游戏核心，管理游戏内的所有事宜。 */
export class MinecraftPicrossGame {
    constructor() {
        this.settings = new Settings(this);
        this.developerSettings = new DeveloperSettings(this);
        this.progress = new Progress(this);
        this.themeManager = new ThemeManager(this);
        this.menu = new Menu(this);
        this.animationManager = new AnimationManager(this);
        this.loadGame();
    }

    // #region - 版本管理

    /** 版本号。 */
    readonly version: string = "2.0 - Snapshot 4";

    /** 是否为稳定版本。 */
    readonly isStableVersion: boolean = false;

    // #endregion
    // #region - 游戏变量

    /** 主题管理器，用于管理所有的主题。 */
    readonly themeManager: ThemeManager;

    /** 动画管理器，游戏中所有需要取用的动画都可以在这里取用。 */
    readonly animationManager: AnimationManager;

    /** 当前游戏的进度。 */
    readonly progress: Progress;

    /** 当前游戏使用的主菜单。 */
    readonly menu: Menu;

    /** 设置。 */
    readonly settings: Settings;

    /** 开发者设置。 */
    readonly developerSettings: DeveloperSettings;

    // #endregion
    // #region - 设置变量

    /** 是否开启了自动纠正。 */
    autoCorrectEnabled: boolean = true;

    // #endregion
    // #region - 启动游戏

    /** 启动游戏。 */
    async loadGame() {
        // 读取已保存的自动纠正设置
        const autoCorrect = minecraft.world.getDynamicProperty("picross:autoCorrectEnabled") as boolean | undefined;
        if (autoCorrect !== undefined) this.autoCorrectEnabled = autoCorrect;

        // 在实例化主菜单之前，需要尝试添加预加载的常加载区域，否则会报错
        const alreadyHasTickingarea = minecraft.world.getDynamicProperty("picross:alreadyHasTickingarea") as boolean | undefined;
        if (!alreadyHasTickingarea) {
            minecraft.world.setDynamicProperty("picross:alreadyHasTickingarea", true);
            // 因为 2.4.0 的脚本没有常加载区域方法，先凑合着用命令 :)
            lib.DimensionUtils.getOverworld().runCommand("tickingarea add -64 0 -64 63 0 63 gameArea true");
            await minecraft.system.waitTicks(40);
        }

        // 加载主题
        const theme = this.themeManager.current;
        await theme.loadFull();

        // 启动菜单
        this.menu.activate();
        this.menu.pageManager.place();

        // 检查玩家是否出界，如果出界则将玩家传送回来
        const range = new minecraft.BlockVolume(theme.range.from, theme.range.to);
        minecraft.system.runInterval(() => {
            lib.PlayerUtils.getAll().forEach(player => {
                const playerInRange = lib.EntityUtils.isInVolume(player, range);
                if (!playerInRange) {
                    player.teleport(theme.getOffsetLocation(0, 1, 22), {
                        facingLocation: theme.getOffsetLocation(0, 1, 0),
                    });
                    lib.PlayerUtils.notify(player, {
                        title: "§1",
                        subtitle: { translate: "subtitle.warning.playerOutOfRange" },
                        titleOptions: { fadeInDuration: 0, fadeOutDuration: 20, stayDuration: 80 },
                        sound: "mob.villager.no",
                        soundDelay: 3,
                    });
                }
            });
        }, 20);
    }

    // #endregion
    showSettings(player: minecraft.Player) {
        const mainForm = new lib.CustomForm(player, "设置（临时）", "modal");
        mainForm
            .toggle(
                "自动纠正",
                value => {
                    this.autoCorrectEnabled = value;
                    minecraft.world.setDynamicProperty("picross:autoCorrectEnabled", value);
                },
                { default: this.autoCorrectEnabled },
            )
            .show();
    }
}

// #endregion
