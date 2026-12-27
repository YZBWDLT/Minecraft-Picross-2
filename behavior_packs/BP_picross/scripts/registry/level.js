// *-*-*-*-*-*-* 关卡注册表 *-*-*-*-*-*-*
// 注册所有的关卡信息。
import { car, chest, creeper, glasses, letterG, powerSource } from "../levels/picross1Chapter1";
import { smile } from "../levels/tutorial";
import { angry, gear, heart, wifi, Japanese_no, bow, moon, Aries, letter_a, tree, Cancer, weel, weather_vane, letter_B, bomb, } from "../levels/5x5";
import { like, four, helicopter, alarm_clock, marigold_seedling, diary, clover, Tai_Chi, mosquito_coil, jar, wolf, lantern, elephant, die, footprint, note, little_dog, hylia_shield, blinkroot, toilet_paper, bilibili, monkey, coin, clubs, chess_king, } from "../levels/10x10";
import { steak, bat, green, loach, flying_fish, alan, film, Tank, molotov, hallowed_hood, } from "../levels/15x10";
import { chocliz, teru_teru_bozu, helm, angler, get_above, } from "../levels/10x15";
import { train, sunshade, master_sword, mango, snake, ikun, pine, furnace, fossil, cupcake, cucco, rose, hair_dryer, sailboat, nest, chandelier, N3DS, hand_sanitizer, treasure, Tutankhamun, man, Chaplin, miner, deer, toy_plane, octopus_bocchi, strawberry, phonograph, football_helmet, mailbox, runner_zhang, slot_machine, lighthouse, hot_air_balloon, corn, angry_bird, news, tiger, music_box, paper_windmill, sun_dog, pufferfish, satellite_dish, ambulance, fist, niu_lai, ant, pendulum_clock, senbazuru, Mickey, SpongeBob, hippo, coffee, ebike, lion, xu, companion_cube, fountain, quit, tsuchinoko_bocchi, save, load, } from "../levels/15x15";
import { suicide, scream, roast_chicken, ema, revolver, Notch_vs_Gu, Briar, find_yuxi, Mickey_Clubhouse, fat_fish, } from "../levels/20x15";
import { crazy_dave, panda, US_Capitol, magic_lamp, chameleon, sb_zhang3, tenshu, owl, tricycle, Im_487, Wolffy, spade_k, motor_race, cyber_luxun, crab, Tathagata, Hak_Fu, jack_o_lantern, bite_lighter, plantern, unbeatable, } from "../levels/20x20";
import { ClueTestLevel1, ClueTestLevel2, gapTestLevel1, gapTestLevel2, gapTestLevel3, gapTestLevel4, gapTestLevel5, sizeTestLevel1, } from "../levels/test";
/** 所有关卡。
 * @remarks
 * 该注册表是一个`LevelData[][]`的形式。
 * 其中第 1 层的数组代表一个个的章节，按顺序分别代表第 1、2、3、...章。每个模式对应的第一个章节对应的为教程关卡。章节内可能会不存在关卡。
 * 而第 2 层的数组则代表章节内的一个个关卡，按顺序分别代表该章节内的第 1、2、3、...关。
 */
export const levels = {
    /** 主线关卡。 */
    main: [
        [smile],
        [
            angry,
            gear,
            heart,
            wifi,
            Japanese_no,
            like,
            four,
            helicopter,
            alarm_clock,
            marigold_seedling,
            train,
            sunshade,
            master_sword,
            mango,
            snake,
        ],
        [
            bow,
            moon,
            Aries,
            letter_a,
            tree, diary,
            clover,
            Tai_Chi,
            mosquito_coil,
            jar,
            ikun,
            pine,
            furnace,
            fossil,
            cupcake
        ],
        [
            Cancer,
            weel,
            weather_vane,
            letter_B,
            bomb,
            wolf,
            lantern,
            elephant,
            die,
            footprint,
            cucco,
            rose,
            hair_dryer,
            sailboat,
            nest
        ],
        [
            note,
            little_dog,
            hylia_shield,
            blinkroot,
            toilet_paper,
            steak,
            bat,
            green,
            loach,
            flying_fish,
            chandelier,
            N3DS,
            hand_sanitizer,
            treasure,
            Tutankhamun,
        ],
        [
            man,
            Chaplin,
            miner,
            deer,
            toy_plane,
            octopus_bocchi,
            strawberry,
            phonograph,
            football_helmet,
            mailbox,
            suicide,
            scream,
            roast_chicken,
            ema,
            revolver,
        ],
        [
            runner_zhang,
            slot_machine,
            lighthouse,
            hot_air_balloon,
            corn,
            angry_bird,
            news,
            tiger,
            music_box,
            paper_windmill,
            crazy_dave,
            panda,
            US_Capitol,
            magic_lamp,
            chameleon,
        ],
        [
            bilibili,
            monkey,
            coin,
            clubs,
            chess_king,
            sun_dog,
            pufferfish,
            satellite_dish,
            ambulance,
            fist,
            Notch_vs_Gu,
            Briar,
            find_yuxi,
            Mickey_Clubhouse,
            fat_fish,
        ],
        [
            chocliz,
            teru_teru_bozu,
            helm,
            angler,
            get_above,
            niu_lai,
            ant,
            pendulum_clock,
            senbazuru,
            Mickey,
            sb_zhang3,
            tenshu,
            owl,
            tricycle,
            Im_487,
        ],
        [
            alan,
            film,
            Tank,
            molotov,
            hallowed_hood,
            SpongeBob,
            hippo,
            coffee,
            ebike,
            lion,
            Wolffy,
            spade_k,
            motor_race,
            cyber_luxun,
            crab,
        ],
        [
            xu,
            companion_cube,
            fountain,
            quit,
            paper_windmill,
            tsuchinoko_bocchi,
            save,
            load,
            Tathagata,
            chameleon,
            Hak_Fu,
            jack_o_lantern,
            bite_lighter,
            plantern,
            unbeatable,
        ],
    ],
    /** 迷你游戏 - 间隔模式。 */
    gap: [],
    /** 迷你游戏 - 打乱模式。 */
    shuffle: [],
    /** 迷你游戏 - 宽数字模式。 */
    wideClue: [],
    /** 迷你游戏 - 雷达模式。 */
    radar: [],
    /** 拼图模式。 */
    mosaic: [],
    /** 1 代普通关卡。 */
    picross1Normal: [
        [], // 教程关卡
        [creeper, powerSource, letterG, chest, glasses, car], // 第 1 章
    ],
    /** 1 代困难关卡。 */
    picross1Hard: [],
    /** 1 代间隔模式。 */
    picross1Gap: [],
    /** 1 代打乱模式。 */
    picross1Shuffle: [],
};
/** 所有测试关卡。这些关卡可以在开发者设置中启动，且不会记录到任何关卡数据上。 */
export const testLevels = [
    gapTestLevel1,
    gapTestLevel2,
    gapTestLevel3,
    gapTestLevel4,
    gapTestLevel5,
    sizeTestLevel1,
    ClueTestLevel1,
    ClueTestLevel2,
];
