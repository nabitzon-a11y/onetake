import 'server-only';
import type { ActionClip, LedgerEntry, OneTakeMission, OneTakeUser, PaymentRecord } from '@/types';
import type { OneTakeRepository } from './types';

export interface StoreState {
  users: Record<string, OneTakeUser>;
  missions: Record<string, OneTakeMission>;
  clips: Record<string, ActionClip>;
  payments: Record<string, PaymentRecord>;
  ledger: LedgerEntry[];
}

export function createSeedState(): StoreState {
  const now = new Date().toISOString();

  const missions: Record<string, OneTakeMission> = {
    'm-contest-moonwalk': {
      id: 'm-contest-moonwalk',
      kind: 'daily_habit',
      title: {
        ko: '🏆 [제1회 콘테스트] 10초 원샷 문워크 대회',
        en: '🏆 [Contest #1] 10s One-Shot Moonwalk Contest',
        id: '🏆 [Kontes #1] Kontes Moonwalk 10d One-Shot',
        vi: '🏆 [Cuộc thi #1] Thi Moonwalk 10s One-Shot',
        es: '🏆 [Concurso #1] Concurso Moonwalk 10s One-Shot',
        zh: '🏆 [第1届大赛] 10秒一镜到底太空步大赛',
        ja: '🏆 [第1回コンテスト] 10秒ワンショット・ムーンウォーク大会',
      },
      instruction: {
        ko: '고정 거치(후면) 또는 전신/하체가 잘 보이게 편집 없는 10초 문워크 원테이크!',
        en: 'Fixed rear camera showing smooth, uncut 10s Moonwalk footwork!',
        id: 'Kamera belakang tetap menampilkan gerakan Moonwalk 10d tanpa edit!',
        vi: 'Camera sau cố định quay trọn 10s bước nhảy Moonwalk không cắt ghép!',
        es: 'Cámara trasera fija mostrando 10s de Moonwalk fluido sin cortes!',
        zh: '固定机位拍摄清晰脚步，10秒无剪辑流畅太空步挑战！',
        ja: '固定カメラで足元がはっきり映るノーカット10秒ムーンウォーク！',
      },
      viewpoint: 'static_third_person',
      durationHintSec: 10,
      rewardAp: 0,
      bountyPi: 0,
      targetCount: 100,
      completedCount: 0,
      creatorUid: 'system',
      creatorName: 'OneTake Contest',
      status: 'active',
      createdAt: now,
    },
    'm-bottle-cap': {
      id: 'm-bottle-cap',
      kind: 'daily_habit',
      title: {
        ko: '🎯 물병 던져 세우기 챌린지',
        en: '🎯 Bottle Flip Challenge',
        id: '🎯 Tantangan Lempar Botol',
        vi: '🎯 Thử thách Lật Chai',
        es: '🎯 Reto Bottle Flip',
        zh: '🎯 抛水瓶立起挑战',
        ja: '🎯 ペットボトル立てチャレンジ',
      },
      instruction: {
        ko: '물병을 던져 세워보세요! 실패해도 재미있으면 OK (셀카·후면 모두 가능)',
        en: 'Uncut bottle flip challenge! Funny fails are welcome too (Selfie or Rear cam)',
        id: 'Tantangan lempar botol tanpa edit! Gagal lucu juga boleh',
        vi: 'Thử thách lật chai không cắt ghép! Thất bại hài hước vẫn OK',
        es: 'Reto Bottle Flip sin cortes. ¡Los intentos divertidos también cuentan!',
        zh: '一镜到底抛水瓶立起挑战！搞笑失败也可以（前置/后置均可）',
        ja: 'ノーカットでボトルフリップに挑戦！面白い失敗もOK（自撮り・背面どちらも可）',
      },
      viewpoint: 'static_third_person',
      durationHintSec: 9,
      rewardAp: 100,
      bountyPi: 0,
      targetCount: 100,
      completedCount: 18,
      creatorUid: 'system',
      creatorName: 'OneTake Playground',
      status: 'active',
      createdAt: now,
    },
    'm-desk-reset': {
      id: 'm-desk-reset',
      kind: 'daily_habit',
      title: {
        ko: '✨ 자유 주제: 나만의 10초 원테이크 자랑·일상 묘기',
        en: '✨ Open 10s OneTake: Daily Trick, Pet, or Talent',
        id: '✨ Bebas 10d: Trik Harian, Hewan, atau Bakat',
        vi: '✨ Tự do 10s: Mẹo hay, Thú cưng hoặc Tài lẻ',
        es: '✨ Libre 10s: Truco diario, Mascota o Talento',
        zh: '✨ 自由10秒：晒绝活、萌宠或日常一镜到底',
        ja: '✨ フリー10秒：日常の特技・ペット・自慢の一発撮り',
      },
      instruction: {
        ko: '한 손 달걀 깨기, 반려동물 재롱, 커피 아트 등 편집 없는 10초라면 무엇이든 도전!',
        en: 'One-hand egg crack, pet trick, latte art — anything real in 10s uncut!',
        id: 'Pecahkan telur satu tangan, trik hewan, atau apa saja 10d tanpa edit!',
        vi: 'Đập trứng một tay, trò vui thú cưng — bất kỳ khoảnh khắc 10s thật nào!',
        es: 'Romper huevo con una mano, truco con mascota o lo que sea en 10s reales.',
        zh: '单手打蛋、萌宠才艺、咖啡拉花——只要10秒真实无剪辑都可以！',
        ja: '片手卵割り、ペットの芸、ラテアートなどノーカット10秒なら何でも挑戦！',
      },
      viewpoint: 'egocentric_hand',
      durationHintSec: 10,
      rewardAp: 100,
      bountyPi: 0,
      targetCount: 100,
      completedCount: 12,
      creatorUid: 'system',
      creatorName: 'OneTake Playground',
      status: 'active',
      createdAt: now,
    },
    'm-ziplock-edge': {
      id: 'm-ziplock-edge',
      kind: 'robot_edge',
      title: {
        ko: '[로봇 난제] 투명 지퍼백 한 손으로 열기',
        en: '[Robot Edge] Open transparent zip-lock bag',
        id: '[Tantangan Robot] Buka plastik zip transparan',
        vi: '[Thử thách Robot] Mở túi zip trong suốt',
        es: '[Reto Robot] Abrir bolsa zip transparente',
        zh: '[机器人难题] 单手打开透明密封袋',
        ja: '[ロボット難題] 透明ジッパーバッグを片手で開ける',
      },
      instruction: {
        ko: '로봇 비전이 가장 어려워하는 투명 재질 파지! 밝은 배경에서 8초 원테이크',
        en: 'Transparent material grasp edge-case! 8s OneTake over clean surface',
        id: 'Kasus sulit bahan transparan! Rekam 8d di atas meja terang',
        vi: 'Vật liệu trong suốt khó nhận diện! Quay 8s trên nền sáng',
        es: 'Caso difícil de material transparente: toma de 8s sobre fondo claro',
        zh: '机器人视觉最难处理的透明材质抓取！在明亮桌面8秒一镜到底',
        ja: 'ロボット視覚が最も苦手な透明素材の把持！明るい背景で8秒ワンテイク',
      },
      viewpoint: 'egocentric_hand',
      durationHintSec: 8,
      rewardAp: 100,
      bountyPi: 0,
      targetCount: 50,
      completedCount: 7,
      creatorUid: 'system',
      creatorName: 'SoloHost Lab',
      status: 'active',
      createdAt: now,
    },
    'm-glass-cup-bounty': {
      id: 'm-glass-cup-bounty',
      kind: 'custom_bounty',
      title: {
        ko: '[SoloHost 의뢰] 투명 유리컵 쟁반 위로 옮기기',
        en: '[SoloHost Bounty] Transfer clear glass cup onto tray',
        id: '[Misi SoloHost] Pindahkan gelas kaca ke baki',
        vi: '[Nhiệm vụ SoloHost] Đặt cốc thủy tinh lên khay',
        es: '[Misión SoloHost] Mover vaso de vidrio a bandeja',
        zh: '[SoloHost 委托] 将透明玻璃杯移到托盘上',
        ja: '[SoloHost 依頼] 透明グラスをトレイの上へ移動する',
      },
      instruction: {
        ko: 'OpenMind OM1 테스트용! 손과 유리컵만 보이게 흔들림 없이 7초 촬영',
        en: 'For OpenMind OM1 edge testing. Hands & glass only, steady 7s shot',
        id: 'Untuk uji node OM1. Hanya tangan & gelas, stabil 7 detik',
        vi: 'Dùng thử nghiệm OM1. Chỉ tay & cốc thủy tinh, giữ chắc 7s',
        es: 'Para pruebas OM1. Solo manos y vaso, toma estable de 7s',
        zh: '用于 OpenMind OM1 边缘节点测试！仅露双手和玻璃杯，稳定拍摄7秒',
        ja: 'OpenMind OM1 テスト用！手とグラスだけが映るようにブレなく7秒撮影',
      },
      viewpoint: 'static_third_person',
      durationHintSec: 7,
      rewardAp: 100,
      bountyPi: 2,
      targetCount: 25,
      completedCount: 5,
      creatorUid: 'solohost_node_01',
      creatorName: 'pi_solohost_kr',
      status: 'active',
      createdAt: now,
    },
    'm-fold-towel': {
      id: 'm-fold-towel',
      kind: 'robot_edge',
      title: {
        ko: '[변형체] 작은 수건 반듯하게 2번 접기',
        en: '[Deformable] Fold a small towel neatly twice',
        id: '[Deformable] Lipat handuk kecil rapi dua kali',
        vi: '[Biến dạng] Gấp gọn khăn nhỏ làm hai lần',
        es: '[Deformable] Dobla una toalla pequeña dos veces',
        zh: '[柔性物体] 将小毛巾整齐对折两次',
        ja: '[変形体] 小さなタオルをきれいに2回たたむ',
      },
      instruction: {
        ko: '로봇이 가장 어려워하는 천 변형 동작! 두 손과 수건만 나오게 8~12초 촬영',
        en: 'Deformable cloth manipulation! Hands and towel only in 8–12s OneTake',
        id: 'Manipulasi kain lentur! Hanya tangan & handuk 8–12d',
        vi: 'Thao tác vải mềm! Chỉ tay & khăn trong 8–12s',
        es: 'Manipulación de tela: solo manos y toalla en 8–12s',
        zh: '柔性布料操作挑战！8–12秒仅拍摄双手与毛巾',
        ja: '布の変形操作チャレンジ！8〜12秒で両手とタオルのみ撮影',
      },
      viewpoint: 'static_third_person',
      durationHintSec: 10,
      rewardAp: 0,
      bountyPi: 0,
      targetCount: 60,
      completedCount: 4,
      creatorUid: 'system',
      creatorName: 'SoloHost Lab',
      status: 'active',
      createdAt: now,
    },
    'm-door-handle': {
      id: 'm-door-handle',
      kind: 'daily_habit',
      title: {
        ko: '[공간·POV] 한 손으로 문고리 열고 지나가기',
        en: '[Nav POV] Open door handle & step through',
        id: '[Nav POV] Buka gagang pintu & lewati',
        vi: '[Nav POV] Mở tay nắm cửa & bước qua',
        es: '[Nav POV] Abrir manija de puerta y pasar',
        zh: '[空间 POV] 单手拧开门把手并走过',
        ja: '[空間 POV] 片手でドアノブを開けて通る',
      },
      instruction: {
        ko: '1인칭 POV로 한 손 촬영! 문고리 파지→열기→문턱 통과를 7~10초 원테이크',
        en: '1st-person POV one-handed! Grasp handle → open → pass doorway in 7–10s',
        id: 'POV satu tangan! Pegang gagang → buka → lewati pintu 7–10d',
        vi: 'POV một tay! Nắm tay cửa → mở → bước qua trong 7–10s',
        es: 'POV a una mano: agarrar manija → abrir → cruzar en 7–10s',
        zh: '第一人称单手 POV：握把手→开门→通过门框，7–10秒完成',
        ja: '一人称片手 POV：ノブを握る→開ける→通過するを7〜10秒で撮影',
      },
      viewpoint: 'egocentric_hand',
      durationHintSec: 8,
      rewardAp: 100,
      bountyPi: 0,
      targetCount: 80,
      completedCount: 9,
      creatorUid: 'system',
      creatorName: 'OneTake Core',
      status: 'active',
      createdAt: now,
    },
  };

  const clips: Record<string, ActionClip> = {
    'clip-seed-1': {
      id: 'clip-seed-1',
      missionId: 'm-bottle-cap',
      missionTitle: 'Open water bottle cap & pour a cup',
      uid: 'seed_pioneer_1',
      username: 'minho_pi',
      viewpoint: 'static_third_person',
      durationSec: 9,
      videoUrl: null,
      thumbnailUrl: null,
      aiQualityScore: 95,
      cutsDetected: false,
      piiClean: true,
      actionSegments: [
        { t: '0.0-1.2s', action: 'idle_ready_buffer', object: 'bottle' },
        { t: '1.2-4.0s', action: 'grasp_and_twist_cap', object: 'bottle_cap' },
        { t: '4.0-7.4s', action: 'tilt_and_pour_water', object: 'cup' },
        { t: '7.4-9.0s', action: 'place_bottle_idle', object: 'table' },
      ],
      coachingTip: '시작·종료 1초 정지 프레임이 안정적이며 손과 물병 대비가 선명합니다.',
      consentRobotTraining: true,
      passVotes: 4,
      rejectVotes: 0,
      status: 'verified',
      votedBy: { v1: 'pass', v2: 'pass', v3: 'pass', v4: 'pass' },
      isSeed: true,
      createdAt: now,
    },
    'clip-seed-2': {
      id: 'clip-seed-2',
      missionId: 'm-ziplock-edge',
      missionTitle: '[Robot Edge] Open transparent zip-lock bag',
      uid: 'seed_pioneer_2',
      username: 'jakarta_dev',
      viewpoint: 'egocentric_hand',
      durationSec: 8,
      videoUrl: null,
      thumbnailUrl: null,
      aiQualityScore: 91,
      cutsDetected: false,
      piiClean: true,
      actionSegments: [
        { t: '0.0-1.0s', action: 'idle_ready_buffer', object: 'ziplock_bag' },
        { t: '1.0-3.8s', action: 'pinch_seal_strip', object: 'ziplock_seal' },
        { t: '3.8-6.8s', action: 'pull_apart_opening', object: 'ziplock_bag' },
        { t: '6.8-8.0s', action: 'hold_open_idle', object: 'ziplock_bag' },
      ],
      coachingTip: 'Steady uncut OneTake with sharp hand-object contrast.',
      consentRobotTraining: true,
      passVotes: 2,
      rejectVotes: 0,
      status: 'pending',
      votedBy: { v1: 'pass', v2: 'pass' },
      isSeed: true,
      createdAt: now,
    },
    'clip-seed-3': {
      id: 'clip-seed-3',
      missionId: 'm-glass-cup-bounty',
      missionTitle: '[SoloHost Bounty] Transfer clear glass cup onto tray',
      uid: 'seed_pioneer_3',
      username: 'hanoi_builder',
      viewpoint: 'static_third_person',
      durationSec: 7,
      videoUrl: null,
      thumbnailUrl: null,
      aiQualityScore: 93,
      cutsDetected: false,
      piiClean: true,
      actionSegments: [
        { t: '0.0-1.0s', action: 'idle_ready_buffer', object: 'glass_cup' },
        { t: '1.0-3.2s', action: 'grasp_cylindrical_cup', object: 'glass_cup' },
        { t: '3.2-5.6s', action: 'translate_above_tray', object: 'tray' },
        { t: '5.6-7.0s', action: 'place_and_release_idle', object: 'tray' },
      ],
      coachingTip: 'Clean trajectory with zero camera shake. Ready for OM1 edge node.',
      consentRobotTraining: true,
      passVotes: 3,
      rejectVotes: 0,
      status: 'verified',
      votedBy: { v1: 'pass', v2: 'pass', v3: 'pass' },
      isSeed: true,
      createdAt: now,
    },
  };

  return { users: {}, missions, clips, payments: {}, ledger: [] };
}

export class MemoryRepository implements OneTakeRepository {
  constructor(protected state: StoreState = createSeedState()) {}

  async listUsers() {
    return Object.values(this.state.users);
  }

  async getUser(uid: string) {
    return this.state.users[uid] ?? null;
  }

  async saveUser(user: OneTakeUser) {
    this.state.users[user.uid] = user;
    return user;
  }

  async listMissions() {
    return Object.values(this.state.missions).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async getMission(id: string) {
    return this.state.missions[id] ?? null;
  }

  async saveMission(mission: OneTakeMission) {
    this.state.missions[mission.id] = mission;
    return mission;
  }

  async listClips() {
    return Object.values(this.state.clips).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async getClip(id: string) {
    return this.state.clips[id] ?? null;
  }

  async saveClip(clip: ActionClip) {
    this.state.clips[clip.id] = clip;
    return clip;
  }

  async deleteClip(id: string) {
    delete this.state.clips[id];
  }

  async countUserClipsToday(uid: string, dateIsoPrefix: string) {
    return Object.values(this.state.clips).filter(
      (c) => c.uid === uid && c.createdAt.startsWith(dateIsoPrefix),
    ).length;
  }

  async listPayments() {
    return Object.values(this.state.payments);
  }

  async getPayment(paymentId: string) {
    return this.state.payments[paymentId] ?? null;
  }

  async savePayment(record: PaymentRecord) {
    this.state.payments[record.paymentId] = record;
    return record;
  }

  async addLedgerEntry(entry: LedgerEntry) {
    this.state.ledger.unshift(entry);
    return entry;
  }

  async listLedger(uid: string, limit = 20) {
    return this.state.ledger.filter((e) => e.uid === uid).slice(0, limit);
  }
}
