// *-*-*-*-*-*-* 主菜单 *-*-*-*-*-*-*
// 主菜单界面与选关界面。作为广义上的“关卡”，它负责摆放选关实体并启动具体的关卡。
import * as minecraft from "@minecraft/server";
import * as lib from "../lib";
import * as constants from "../constants";
import { levels } from "../registry/levels";
import { getCurrentTheme } from "../registry/theme";
import { setCurrentPuzzleProvider, settings } from "./settings";
import { Level } from "./level";
/** 代表一个菜单关卡。 */
export class Menu {
    constructor() {
        this.placeEntities();
        // 设置界面要查「当前关卡的谜题」，把取关卡的途径登记过去
        setCurrentPuzzleProvider(() => this.level?.game);
        this.start(constants.MenuPage.ChooseLevel);
        this.activate();
    }
    /** 摆放选关界面的 15 个关卡按钮、翻页条、退出按钮与教程按钮。 */
    placeEntities() {
        const LevelButtonFamily = "picross:level_button";
        const LevelButtonGrid = { columns: 5, spacing: 5, firstX: -10, firstZ: 4 };
        const { boardCenter } = getCurrentTheme(settings);
        const y = boardCenter.y + 1;
        // 清除原有实体
        lib.EntityUtils.removeAll({ families: [LevelButtonFamily] });
        lib.EntityUtils.removeAll({ type: "picross:page" });
        // 关卡实体
        for (let level = 1; level <= 15; level++) {
            const index = level - 1;
            const column = index % LevelButtonGrid.columns;
            const row = Math.floor(index / LevelButtonGrid.columns);
            lib.EntityUtils.add(`picross:level_button_${level}`, {
                x: boardCenter.x + LevelButtonGrid.firstX + column * LevelButtonGrid.spacing + 0.5, // 中心化处理
                y,
                z: boardCenter.z + LevelButtonGrid.firstZ + row * LevelButtonGrid.spacing + 0.5,
            });
        }
        // 翻页条
        lib.EntityUtils.add("picross:page", { x: boardCenter.x + 0.5, y, z: boardCenter.z + 19 });
        // 退出与教程按钮
        lib.EntityUtils.add("picross:level_button_quit", { x: boardCenter.x - 14.5, y, z: boardCenter.z + 1.5 });
        lib.EntityUtils.add("picross:level_button_tutorial", { x: boardCenter.x + 15.5, y, z: boardCenter.z + 1.5 });
    }
    /** 当前所处的页面。 */
    page = constants.MenuPage.MainMenu;
    /** 当前页面所开启的章节。 */
    chapter = 1;
    /** 该选关页面所对应的模式。 */
    mode = constants.Mode.Main;
    /** 当前正在运行的关卡。若当前不存在正在运行的关卡，返回`undefined`。 */
    level;
    /** 启动主菜单。 */
    start(page, mode = constants.Mode.Main, chapter = 1) {
        // 设置当前未开启任何关卡
        this.level = void 0;
        // 设置菜单状态
        this.page = page;
        this.mode = mode;
        this.chapter = chapter;
        // 播放音乐并移除玩家的物品
        lib.PlayerUtils.getAll().forEach(player => this.initPlayer(player));
        // 放置关卡编号（临时）
        lib.BlockUtils.set({
            id: "picross:clue_block_1",
            location: { x: -4, y: -40, z: -2 },
            states: { "minecraft:cardinal_direction": "north" },
        });
        lib.BlockUtils.set({
            id: "picross:clue_block_2",
            location: { x: -2, y: -40, z: -2 },
            states: { "minecraft:cardinal_direction": "north" },
        });
        lib.BlockUtils.set({
            id: "picross:clue_block_3",
            location: { x: 0, y: -40, z: -2 },
            states: { "minecraft:cardinal_direction": "north" },
        });
        lib.BlockUtils.set({
            id: "picross:clue_block_4",
            location: { x: 2, y: -40, z: -2 },
            states: { "minecraft:cardinal_direction": "north" },
        });
        lib.BlockUtils.set({
            id: "picross:clue_block_5",
            location: { x: 4, y: -40, z: -2 },
            states: { "minecraft:cardinal_direction": "north" },
        });
        lib.BlockUtils.set({
            id: "picross:clue_block_6",
            location: { x: -4, y: -40, z: 0 },
            states: { "minecraft:cardinal_direction": "north" },
        });
        lib.BlockUtils.set({
            id: "picross:clue_block_7",
            location: { x: -2, y: -40, z: 0 },
            states: { "minecraft:cardinal_direction": "north" },
        });
        lib.BlockUtils.set({
            id: "picross:clue_block_8",
            location: { x: 0, y: -40, z: 0 },
            states: { "minecraft:cardinal_direction": "north" },
        });
        lib.BlockUtils.set({
            id: "picross:clue_block_9",
            location: { x: 2, y: -40, z: 0 },
            states: { "minecraft:cardinal_direction": "north" },
        });
        lib.BlockUtils.set({
            id: "picross:clue_block_10",
            location: { x: 4, y: -40, z: 0 },
            states: { "minecraft:cardinal_direction": "north" },
        });
        lib.BlockUtils.set({
            id: "picross:clue_block_11",
            location: { x: -4, y: -40, z: 2 },
            states: { "minecraft:cardinal_direction": "north" },
        });
        lib.BlockUtils.set({
            id: "picross:clue_block_12",
            location: { x: -2, y: -40, z: 2 },
            states: { "minecraft:cardinal_direction": "north" },
        });
        lib.BlockUtils.set({
            id: "picross:clue_block_13",
            location: { x: 0, y: -40, z: 2 },
            states: { "minecraft:cardinal_direction": "north" },
        });
        lib.BlockUtils.set({
            id: "picross:clue_block_14",
            location: { x: 2, y: -40, z: 2 },
            states: { "minecraft:cardinal_direction": "north" },
        });
        lib.BlockUtils.set({
            id: "picross:clue_block_15",
            location: { x: 4, y: -40, z: 2 },
            states: { "minecraft:cardinal_direction": "north" },
        });
    }
    /** 开始关卡。 */
    startLevel(level) {
        const levelData = levels[this.mode][this.chapter]?.[level - 1];
        if (!levelData)
            return minecraft.world.sendMessage(`§c不合法的关卡。请确认关卡 ${this.mode}: ${this.chapter}-${level} 是否存在`);
        this.level = new Level(this, levelData, level);
        lib.PlayerUtils.getAll().forEach(player => player.stopMusic());
    }
    /** 当主菜单初始化或玩家重新进入时，初始化玩家。 */
    initPlayer(player) {
        player.playMusic("select_common_level", { loop: true, fade: 1 });
        lib.ItemUtils.removeItem(player);
    }
    /** 清空上一阶段的时间线与事件，重新挂上主菜单需要的监听。 */
    activate() {
        // ===== 终止所有时间线和事件 =====
        lib.gameSystem.unsubscribeAllTimelines();
        lib.gameSystem.unsubscribeAllEvents();
        // ===== 玩家破坏方块检测 =====
        // 阻止玩家破坏一切方块，不阻止开发者
        lib.gameSystem.subscribeEvent("playerBreakBlockTest", minecraft.world.beforeEvents.playerBreakBlock, event => {
            event.cancel = !event.player.hasTag(constants.AllowBreakBlock);
        });
        // ===== 玩家与方块交互检测 =====
        // 阻止玩家的一切交互，不阻止开发者
        lib.gameSystem.subscribeEvent("playerInteractWithBlockTest", minecraft.world.beforeEvents.playerInteractWithBlock, event => {
            event.cancel = !event.player.hasTag(constants.AllowInteract);
            if (!event.isFirstEvent)
                return;
            // 如果玩家和关卡编号交互，则尝试启动关卡（临时）
            if (event.block.typeId === "picross:clue_block_1")
                minecraft.system.run(() => this.startLevel(1));
            else if (event.block.typeId === "picross:clue_block_2")
                minecraft.system.run(() => this.startLevel(2));
            else if (event.block.typeId === "picross:clue_block_3")
                minecraft.system.run(() => this.startLevel(3));
            else if (event.block.typeId === "picross:clue_block_4")
                minecraft.system.run(() => this.startLevel(4));
            else if (event.block.typeId === "picross:clue_block_5")
                minecraft.system.run(() => this.startLevel(5));
            else if (event.block.typeId === "picross:clue_block_6")
                minecraft.system.run(() => this.startLevel(6));
            else if (event.block.typeId === "picross:clue_block_7")
                minecraft.system.run(() => this.startLevel(7));
            else if (event.block.typeId === "picross:clue_block_8")
                minecraft.system.run(() => this.startLevel(8));
            else if (event.block.typeId === "picross:clue_block_9")
                minecraft.system.run(() => this.startLevel(9));
            else if (event.block.typeId === "picross:clue_block_10")
                minecraft.system.run(() => this.startLevel(10));
            else if (event.block.typeId === "picross:clue_block_11")
                minecraft.system.run(() => this.startLevel(11));
            else if (event.block.typeId === "picross:clue_block_12")
                minecraft.system.run(() => this.startLevel(12));
            else if (event.block.typeId === "picross:clue_block_13")
                minecraft.system.run(() => this.startLevel(13));
            else if (event.block.typeId === "picross:clue_block_14")
                minecraft.system.run(() => this.startLevel(14));
            else if (event.block.typeId === "picross:clue_block_15")
                minecraft.system.run(() => this.startLevel(15));
        });
        // ===== 有新玩家加入时 =====
        // 播放音乐
        lib.gameSystem.subscribeEvent("playerJoinGame", minecraft.world.afterEvents.playerSpawn, event => {
            const { initialSpawn, player } = event;
            if (!initialSpawn)
                return;
            this.initPlayer(player);
        });
    }
}
