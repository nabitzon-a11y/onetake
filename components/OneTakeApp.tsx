'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  Award,
  CheckCircle2,
  ClipboardCopy,
  Cpu,
  Download,
  Film,
  Flame,
  Globe,
  Play,
  PlusCircle,
  ShieldCheck,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Upload,
  Video,
  X,
} from 'lucide-react';
import { api, getAuthToken, setAuthToken } from '@/lib/apiClient';
import { DATASET_PACK, DEMO_MODE_ALLOWED, MISSION_BOUNTY, PASS } from '@/lib/constants';
import {
  DEFAULT_LOCALE,
  SUPPORTED_LOCALES,
  formatKind,
  formatViewpoint,
  getDict,
  pickLocalized,
} from '@/lib/i18n';
import {
  PRO_PASS_META,
  detectEnvironment,
  executeU2APayment,
  signInDemo,
  signInWithPi,
} from '@/lib/piSdk';
import { inspectLocalVideo, type VideoQualityMetrics } from '@/lib/videoClient';
import type {
  ActionClip,
  LedgerEntry,
  Locale,
  MissionKind,
  OneTakeMission,
  OneTakeUser,
  PaymentsMode,
  ViewpointMode,
} from '@/types';

type NavTab = 'missions' | 'feed' | 'solohost' | 'pass';

interface MePayload {
  user: OneTakeUser | null;
  isPro: boolean;
  dailyFreeLeft: number;
  paymentsMode: PaymentsMode;
  ledger: LedgerEntry[];
}

interface SoloHostPayload {
  schema: string;
  compatibleTargets: string[];
  verifiedCount: number;
  unlocked: boolean;
  sampleLimit: number;
  records: Array<Record<string, unknown>>;
}

export default function OneTakeApp() {
  const [locale, setLocale] = useState<Locale>(DEFAULT_LOCALE);
  const t = useMemo(() => getDict(locale), [locale]);

  const [tab, setTab] = useState<NavTab>('missions');
  const [missionFilter, setMissionFilter] = useState<'all' | MissionKind>('all');
  const [feedFilter, setFeedFilter] = useState<'all' | 'pending' | 'verified'>('all');

  const [user, setUser] = useState<OneTakeUser | null>(null);
  const [isPro, setIsPro] = useState(false);
  const [dailyFreeLeft, setDailyFreeLeft] = useState(PASS.FREE_DAILY_CLIPS);
  const [paymentsMode, setPaymentsMode] = useState<PaymentsMode>('mock');
  const [ledger, setLedger] = useState<LedgerEntry[]>([]);

  const [missions, setMissions] = useState<OneTakeMission[]>([]);
  const [clips, setClips] = useState<ActionClip[]>([]);
  const [soloHostData, setSoloHostData] = useState<SoloHostPayload | null>(null);

  const [busyAuth, setBusyAuth] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [booting, setBooting] = useState(true);

  // Capture Modal State
  const [activeMission, setActiveMission] = useState<OneTakeMission | null>(null);
  const [viewpoint, setViewpoint] = useState<ViewpointMode>('egocentric_hand');
  const [durationSec, setDurationSec] = useState<number>(8.5);
  const [thumbUrl, setThumbUrl] = useState<string | null>(null);
  const [frameSamples, setFrameSamples] = useState<string[]>([]);
  const [videoMetrics, setVideoMetrics] = useState<VideoQualityMetrics | null>(null);
  const [videoSelectedName, setVideoSelectedName] = useState<string | null>(null);
  const [selectedVideoFile, setSelectedVideoFile] = useState<File | null>(null);
  const [consentChecked, setConsentChecked] = useState(true);
  const [analyzing, setAnalyzing] = useState(false);
  const [latestClip, setLatestClip] = useState<ActionClip | null>(null);
  const [camOpen, setCamOpen] = useState(false);
  const [facing, setFacing] = useState<'environment' | 'user'>('environment');
  const [recording, setRecording] = useState(false);
  const [recSec, setRecSec] = useState(0);
  const liveVideoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // SoloHost copy state
  const [copiedApi, setCopiedApi] = useState(false);

  // Custom Bounty Form State
  const [bountyTitle, setBountyTitle] = useState('');
  const [bountyInstr, setBountyInstr] = useState('');
  const [bountyVp, setBountyVp] = useState<ViewpointMode>('static_third_person');
  const [bountyPi, setBountyPi] = useState<number>(MISSION_BOUNTY.DEFAULT_PI);
  const [busyPay, setBusyPay] = useState(false);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3200);
  }, []);

  const loadAll = useCallback(async () => {
    try {
      const meRes = await api<MePayload>('/api/me');
      setUser(meRes.user);
      setIsPro(meRes.isPro);
      setDailyFreeLeft(meRes.dailyFreeLeft);
      setPaymentsMode(meRes.paymentsMode);
      setLedger(meRes.ledger);
      if (!meRes.user) return; // Pi 로그인 전에는 앱 데이터를 불러오지 않음

      const [mRes, cRes, shRes] = await Promise.all([
        api<{ missions: OneTakeMission[] }>('/api/missions'),
        api<{ clips: ActionClip[] }>('/api/clips'),
        api<SoloHostPayload>('/api/solohost/export'),
      ]);
      setMissions(mRes.missions);
      setClips(cRes.clips);
      setSoloHostData(shRes);
    } catch {
      /* best-effort */
    } finally {
      setBooting(false);
    }
  }, []);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const saved = window.localStorage.getItem('ot_locale') as Locale | null;
      if (saved && SUPPORTED_LOCALES.some((l) => l.code === saved)) {
        setLocale(saved);
      } else if (navigator.language.startsWith('ko')) {
        setLocale('ko');
      } else if (navigator.language.startsWith('id')) {
        setLocale('id');
      } else if (navigator.language.startsWith('vi')) {
        setLocale('vi');
      } else if (navigator.language.startsWith('es')) {
        setLocale('es');
      } else if (navigator.language.startsWith('zh')) {
        setLocale('zh');
      } else if (navigator.language.startsWith('ja')) {
        setLocale('ja');
      }
    }
    void loadAll();
  }, [loadAll]);

  const changeLocale = (next: Locale) => {
    setLocale(next);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('ot_locale', next);
    }
  };

  /** Pi 로그인 (데모는 로컬 개발에서 명시적으로 켰을 때만) */
  const handleSignIn = async (useDemo = false) => {
    setBusyAuth(true);
    try {
      const res = useDemo && DEMO_MODE_ALLOWED ? await signInDemo('pioneer_demo') : await signInWithPi();
      setUser(res.user);
      await loadAll();
    } catch (err) {
      showToast((err as Error).message);
    } finally {
      setBusyAuth(false);
    }
  };

  const handleSignOut = () => {
    setAuthToken(null);
    setUser(null);
    setIsPro(false);
    setLedger([]);
  };

  const stopInAppCamera = useCallback(() => {
    if (recTimerRef.current) {
      clearInterval(recTimerRef.current);
      recTimerRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      try {
        recorderRef.current.stop();
      } catch {
        /* ignore */
      }
    }
    recorderRef.current = null;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
    setRecording(false);
    setCamOpen(false);
    setRecSec(0);
  }, []);

  const closeCaptureModal = () => {
    stopInAppCamera();
    setActiveMission(null);
  };

  const startInAppCamera = async (targetFacing: 'environment' | 'user' = facing) => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      showToast('Camera unavailable in this browser. Pick a recorded video below.');
      return;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: targetFacing }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      streamRef.current = stream;
      setFacing(targetFacing);
      setCamOpen(true);
      setTimeout(() => {
        if (liveVideoRef.current) {
          liveVideoRef.current.srcObject = stream;
          void liveVideoRef.current.play().catch(() => {});
        }
      }, 60);
    } catch {
      showToast('Camera permission blocked. Record with phone camera, then choose video below.');
    }
  };

  const toggleRecording = () => {
    if (!streamRef.current) return;
    if (recording && recorderRef.current) {
      recorderRef.current.stop();
      return;
    }
    const chunks: BlobPart[] = [];
    const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp8')
      ? 'video/webm;codecs=vp8'
      : MediaRecorder.isTypeSupported('video/mp4')
        ? 'video/mp4'
        : '';
    const mr = mime ? new MediaRecorder(streamRef.current, { mimeType: mime }) : new MediaRecorder(streamRef.current);
    recorderRef.current = mr;
    mr.ondataavailable = (ev) => {
      if (ev.data.size > 0) chunks.push(ev.data);
    };
    const startedAt = Date.now();
    mr.onstop = async () => {
      if (recTimerRef.current) {
        clearInterval(recTimerRef.current);
        recTimerRef.current = null;
      }
      const elapsedSec = Math.round(((Date.now() - startedAt) / 1000) * 10) / 10;
      const blob = new Blob(chunks, { type: mr.mimeType || 'video/webm' });
      const ext = (mr.mimeType || '').includes('mp4') ? 'mp4' : 'webm';
      const file = new File([blob], `onetake-${Date.now()}.${ext}`, { type: blob.type });
      stopInAppCamera();
      try {
        const info = await inspectLocalVideo(file, elapsedSec);
        setDurationSec(info.durationSec);
        setThumbUrl(info.thumbnailDataUrl);
        setFrameSamples(info.frameSamples);
        setVideoMetrics(info.metrics);
        setVideoSelectedName(file.name);
        setSelectedVideoFile(file);
      } catch (err) {
        const code = (err as Error).message;
        showToast(code === 'FILE_TOO_LARGE' ? t.errFileSize : t.errDuration);
      }
    };
    setRecSec(0);
    setRecording(true);
    mr.start(250);
    recTimerRef.current = setInterval(() => {
      const elapsed = Math.floor((Date.now() - startedAt) / 1000);
      setRecSec(elapsed);
      if (elapsed >= 18 && mr.state === 'recording') {
        mr.stop();
      }
    }, 250);
  };

  const openMissionCapture = (mission: OneTakeMission) => {
    stopInAppCamera();
    setActiveMission(mission);
    setViewpoint(mission.viewpoint);
    setDurationSec(mission.durationHintSec);
    setThumbUrl(null);
    setFrameSamples([]);
    setVideoMetrics(null);
    setVideoSelectedName(null);
    setSelectedVideoFile(null);
    setLatestClip(null);
  };

  const handleVideoPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const info = await inspectLocalVideo(file);
      setDurationSec(info.durationSec);
      setThumbUrl(info.thumbnailDataUrl);
      setFrameSamples(info.frameSamples);
      setVideoMetrics(info.metrics);
      setVideoSelectedName(file.name);
      setSelectedVideoFile(file);
    } catch (err) {
      const code = (err as Error).message;
      if (code === 'FILE_TOO_LARGE') showToast(t.errFileSize);
      else showToast(t.errDuration);
    }
  };

  const handleUseSampleClip = () => {
    setDurationSec(activeMission?.durationHintSec ?? 8.5);
    setThumbUrl(null);
    setFrameSamples([]);
    setVideoMetrics(null);
    setSelectedVideoFile(null);
    setVideoSelectedName('sample_onetake_10s.mp4');
  };

  const handleSubmitClip = async () => {
    if (!activeMission || !user) return;
    if (!consentChecked) {
      showToast(t.errConsent);
      return;
    }
    setAnalyzing(true);
    try {
      let storageKey: string | null = null;
      if (selectedVideoFile) {
        const target = await api<{ mode: 'supabase' | 'local'; uploadUrl: string; storageKey: string }>(
          '/api/clips/upload-url',
          {
            method: 'POST',
            body: JSON.stringify({
              contentType: selectedVideoFile.type || 'video/mp4',
              sizeBytes: selectedVideoFile.size,
            }),
          },
        );
        const token = getAuthToken();
        const putRes = await fetch(target.uploadUrl, {
          method: 'PUT',
          headers: {
            'Content-Type': selectedVideoFile.type || 'video/mp4',
            ...(target.mode === 'local' && token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: selectedVideoFile,
        });
        if (!putRes.ok) throw new Error('Video upload failed.');
        storageKey = target.storageKey;
      }

      const res = await api<{ clip: ActionClip; user: OneTakeUser; passedGate: boolean; pendingRewardAp: number }>(
        '/api/clips',
        {
          method: 'POST',
          body: JSON.stringify({
            missionId: activeMission.id,
            viewpoint,
            durationSec,
            locale,
            storageKey,
            thumbnailUrl: thumbUrl,
            frameSamples,
            metrics: videoMetrics,
            consentRobotTraining: true,
          }),
        },
      );
      setLatestClip(res.clip);
      setUser(res.user);
      showToast(
        res.passedGate ? t.clipPendingReward.replace('{ap}', String(res.pendingRewardAp)) : t.statusRejected,
      );
      await loadAll();
    } catch (err) {
      showToast((err as Error).message);
    } finally {
      setAnalyzing(false);
    }
  };

  const handleVote = async (clipId: string, decision: 'pass' | 'reject') => {
    if (!user) {
      showToast(t.needSignIn);
      return;
    }
    try {
      const res = await api<{ clip: ActionClip; user: OneTakeUser }>(`/api/clips/${clipId}/vote`, {
        method: 'POST',
        body: JSON.stringify({ decision }),
      });
      setUser(res.user);
      showToast(t.alreadyVoted);
      await loadAll();
    } catch (err) {
      showToast((err as Error).message);
    }
  };

  const handleReportClip = async (clipId: string) => {
    if (!user) return;
    try {
      await api(`/api/clips/${clipId}/report`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'adult_nsfw' }),
      });
      showToast(t.reportedQuarantined);
      await loadAll();
    } catch (err) {
      showToast((err as Error).message);
    }
  };

  const handleBuyProPass = async () => {
    if (!user) return;
    setBusyPay(true);
    try {
      await executeU2APayment({
        amount: PASS.PRICE_PI,
        memo: 'OneTake Pro Pass (30 days)',
        metadata: PRO_PASS_META,
        paymentsMode,
        authMode: user.mode,
      });
      showToast('Pro Pass Activated (30d)!');
      await loadAll();
    } catch (err) {
      showToast((err as Error).message);
    } finally {
      setBusyPay(false);
    }
  };

  const handleBuyDatasetPack = async () => {
    if (!user) return;
    setBusyPay(true);
    try {
      await executeU2APayment({
        amount: DATASET_PACK.PRICE_PI,
        memo: 'OneTake Verified Dataset Access (OM1)',
        metadata: { kind: 'dataset_pack', packId: 'om1_verified_all', pricePi: DATASET_PACK.PRICE_PI },
        paymentsMode,
        authMode: user.mode,
      });
      showToast(t.datasetUnlocked);
      await loadAll();
    } catch (err) {
      showToast((err as Error).message);
    } finally {
      setBusyPay(false);
    }
  };

  const handleDownloadJsonl = async () => {
    try {
      const token = getAuthToken();
      const res = await fetch('/api/solohost/export?format=jsonl', {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error('Export failed');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = soloHostData?.unlocked ? 'onetake-verified-om1.jsonl' : 'onetake-sample-om1.jsonl';
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      showToast((err as Error).message);
    }
  };

  const handleLaunchBounty = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !bountyTitle.trim() || !bountyInstr.trim()) return;
    setBusyPay(true);
    try {
      await executeU2APayment({
        amount: bountyPi,
        memo: `OneTake Bounty: ${bountyTitle.slice(0, 40)}`,
        metadata: {
          kind: 'custom_mission',
          missionTitle: bountyTitle.trim(),
          missionInstruction: bountyInstr.trim(),
          viewpoint: bountyVp,
          bountyPi,
        },
        paymentsMode,
        authMode: user.mode,
      });
      setBountyTitle('');
      setBountyInstr('');
      showToast('Custom Bounty Live!');
      setTab('missions');
      await loadAll();
    } catch (err) {
      showToast((err as Error).message);
    } finally {
      setBusyPay(false);
    }
  };

  const filteredMissions = useMemo(
    () => (missionFilter === 'all' ? missions : missions.filter((m) => m.kind === missionFilter)),
    [missions, missionFilter],
  );

  const filteredClips = useMemo(() => {
    const base = feedFilter === 'all' ? clips : clips.filter((c) => c.status === feedFilter);
    const uid = user?.uid ?? '';
    const canVote = (c: ActionClip) => c.status === 'pending' && Boolean(uid) && c.uid !== uid && !c.votedBy[uid];
    return [...base].sort((a, b) => Number(canVote(b)) - Number(canVote(a)));
  }, [clips, feedFilter, user?.uid]);

  const soloHostApiUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/api/solohost/export?format=jsonl` : '/api/solohost/export?format=jsonl';

  /* ---------- Pi 로그인 게이트: 로그인 전에는 앱을 사용할 수 없음 ---------- */
  if (!user) {
    const inPiBrowser = typeof window !== 'undefined' && detectEnvironment() !== 'web';
    return (
      <div className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center bg-canvas px-6 text-center text-ink">
        <div className="absolute right-4 top-4 flex items-center rounded-lg border border-canvas-line bg-canvas-card px-1.5 py-1">
          <Globe className="mr-1 h-3 w-3 text-cyan-bright" />
          <select
            aria-label="Language"
            value={locale}
            onChange={(e) => changeLocale(e.target.value as Locale)}
            className="bg-transparent text-[11px] font-semibold text-ink focus:outline-none"
          >
            {SUPPORTED_LOCALES.map((loc) => (
              <option key={loc.code} value={loc.code} className="bg-canvas-card text-ink">
                {loc.short}
              </option>
            ))}
          </select>
        </div>

        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-cyan to-emerald text-canvas shadow-lg shadow-cyan/20">
          <Video className="h-7 w-7" />
        </div>
        <h1 className="mt-4 text-2xl font-extrabold tracking-tight">OneTake</h1>
        <p className="mt-1 text-xs text-ink-mute">{t.brandTagline}</p>

        <div className="mt-8 w-full rounded-2xl border border-canvas-line bg-canvas-card p-5 text-left">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-bright" />
            <h2 className="text-sm font-extrabold">{t.loginGateTitle}</h2>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-ink-soft">{t.loginGateSub}</p>

          {!inPiBrowser && !booting && (
            <p className="mt-3 rounded-xl border border-amber/40 bg-amber/10 p-2.5 text-[11px] leading-relaxed text-amber">
              {t.openInPiBrowser}
            </p>
          )}

          <button
            onClick={() => void handleSignIn(false)}
            disabled={busyAuth || booting}
            className="mt-4 w-full rounded-xl bg-gradient-to-r from-cyan to-emerald py-3 text-sm font-extrabold text-canvas disabled:opacity-50"
          >
            {t.signInPi}
          </button>

          {DEMO_MODE_ALLOWED && (
            <button
              onClick={() => void handleSignIn(true)}
              disabled={busyAuth}
              className="mt-2 w-full rounded-xl border border-canvas-line py-2 text-[11px] font-semibold text-ink-mute"
            >
              {t.signInDemo} (dev only)
            </button>
          )}
        </div>

        {toast && <p className="mt-4 text-xs font-semibold text-rose">{toast}</p>}

        <div className="mt-6 flex justify-center gap-4 text-[11px] text-ink-mute">
          <Link href="/privacy" className="hover:text-ink">
            {t.privacyLink}
          </Link>
          <Link href="/terms" className="hover:text-ink">
            {t.termsLink}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col bg-canvas pb-36 text-ink">
      {/* Top Header */}
      <header className="sticky top-0 z-30 border-b border-canvas-line bg-[#0B0F17]/95 px-4 py-3 backdrop-blur-md">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-cyan to-emerald text-canvas shadow-lg shadow-cyan/20">
              <Video className="h-4 w-4" />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="text-sm font-bold tracking-tight">OneTake</span>
                <span className="rounded-full bg-cyan/15 px-1.5 py-0.5 text-[10px] font-semibold text-cyan-bright">
                  π
                </span>
              </div>
              <p className="text-[10px] text-ink-mute line-clamp-1">{t.brandTagline}</p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <div className="relative flex items-center rounded-lg border border-canvas-line bg-canvas-card px-1.5 py-1">
              <Globe className="mr-1 h-3 w-3 text-cyan-bright" />
              <select
                aria-label="Language"
                value={locale}
                onChange={(e) => changeLocale(e.target.value as Locale)}
                className="bg-transparent text-[11px] font-semibold text-ink focus:outline-none"
              >
                {SUPPORTED_LOCALES.map((loc) => (
                  <option key={loc.code} value={loc.code} className="bg-canvas-card text-ink">
                    {loc.short}
                  </option>
                ))}
              </select>
            </div>

            <button
              onClick={handleSignOut}
              className="rounded-lg border border-emerald/40 bg-emerald/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-bright"
            >
              @{user.username}
            </button>
          </div>
        </div>
      </header>

      {/* Toast */}
      {toast && (
        <div className="fixed left-1/2 top-16 z-50 -translate-x-1/2 rounded-full border border-cyan/40 bg-canvas-soft px-4 py-1.5 text-xs font-semibold text-cyan-bright shadow-lg">
          {toast}
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 space-y-4 px-4 pt-4">
        {/* User Quick Stats Strip */}
        <section className="grid grid-cols-4 gap-2">
          <div className="rounded-2xl border border-canvas-line bg-canvas-card p-2.5 text-center">
            <div className="flex items-center justify-center gap-1 text-amber">
              <Flame className="h-3.5 w-3.5" />
              <span className="text-sm font-bold">{user?.streakDays ?? 0}{t.daysUnit}</span>
            </div>
            <p className="mt-0.5 text-[10px] text-ink-mute">{t.statStreak}</p>
          </div>
          <div className="rounded-2xl border border-canvas-line bg-canvas-card p-2.5 text-center">
            <div className="flex items-center justify-center gap-1 text-cyan-bright">
              <Sparkles className="h-3.5 w-3.5" />
              <span className="text-sm font-bold">{user?.apPoints ?? 0}</span>
            </div>
            <p className="mt-0.5 text-[10px] text-ink-mute">{t.statAp}</p>
          </div>
          <div className="rounded-2xl border border-canvas-line bg-canvas-card p-2.5 text-center">
            <div className="flex items-center justify-center gap-1 text-emerald-bright">
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span className="text-sm font-bold">{user?.clipsUploaded ?? 0}</span>
            </div>
            <p className="mt-0.5 text-[10px] text-ink-mute">{t.statClips}</p>
          </div>
          <div className="rounded-2xl border border-canvas-line bg-canvas-card p-2.5 text-center">
            <span className={`text-xs font-bold ${isPro ? 'text-pi-gold' : 'text-ink-soft'}`}>
              {isPro ? t.proActive : t.freeTier}
            </span>
            <p className="mt-1 text-[10px] text-ink-mute">{t.statPro}</p>
          </div>
        </section>

        {/* TAB 1: MISSIONS & CAPTURE */}
        {tab === 'missions' && (
          <div className="animate-rise space-y-4">
            {(() => {
              const pendingCount = clips.filter((c) => c.status === 'pending').length;
              const verifiedCount =
                soloHostData?.verifiedCount ?? clips.filter((c) => c.status === 'verified').length;
              return (
                <div className="rounded-2xl border border-cyan/25 bg-gradient-to-br from-canvas-card via-canvas-soft to-cyan-soft/30 p-4">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-1.5">
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald/15 px-2 py-0.5 text-[10px] font-bold text-emerald-bright">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-bright" />
                      {t.zeroWaitBadge}
                    </span>
                    <span className="text-[10px] font-semibold text-ink-soft">
                      {t.ecosystemTotalLabel}: <strong className="text-cyan-bright">{verifiedCount}</strong>
                    </span>
                  </div>
                  <h1 className="whitespace-pre-line text-base font-extrabold leading-snug tracking-tight">
                    {t.heroTitle}
                  </h1>
                  <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-ink-soft">{t.heroSub}</p>

                  {/* Zero-Wait Dual Track: Shoot or Verify immediately */}
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => missions[0] && openMissionCapture(missions[0])}
                      disabled={!missions.length}
                      className="flex items-center justify-between rounded-xl border border-cyan/30 bg-[#0B0F17]/80 px-3 py-2 text-left transition hover:border-cyan disabled:opacity-50"
                    >
                      <div>
                        <p className="text-[10px] text-ink-mute">{t.queueShootLabel}</p>
                        <p className="text-sm font-extrabold text-cyan-bright">{missions.length}</p>
                      </div>
                      <Video className="h-4 w-4 text-cyan-bright" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setFeedFilter(pendingCount > 0 ? 'pending' : 'all');
                        setTab('feed');
                      }}
                      className="flex items-center justify-between rounded-xl border border-emerald/30 bg-[#0B0F17]/80 px-3 py-2 text-left transition hover:border-emerald"
                    >
                      <div>
                        <p className="text-[10px] text-ink-mute">{t.queueReviewLabel}</p>
                        <p className="text-sm font-extrabold text-emerald-bright">{pendingCount}</p>
                      </div>
                      <CheckCircle2 className="h-4 w-4 text-emerald-bright" />
                    </button>
                  </div>

                  <div className="mt-3 flex items-center justify-between text-[11px] text-cyan-bright">
                    <span>
                      {t.dailyQuota}: <strong>{isPro ? '∞' : dailyFreeLeft}</strong>
                    </span>
                    <span className="rounded-full bg-canvas/60 px-2 py-0.5 text-[10px] text-ink-soft">
                      4–20s Uncut · No Faces
                    </span>
                  </div>
                </div>
              );
            })()}

            {/* Category Filter */}
            <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
              {(
                [
                  ['all', t.tabAll],
                  ['daily_habit', t.tabHabit],
                  ['robot_edge', t.tabRobot],
                  ['custom_bounty', t.tabBounty],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  onClick={() => setMissionFilter(key)}
                  className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                    missionFilter === key
                      ? 'bg-cyan text-canvas'
                      : 'border border-canvas-line bg-canvas-card text-ink-soft'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* Mission Cards */}
            <div className="space-y-3">
              {filteredMissions.map((m) => (
                <div
                  key={m.id}
                  className="rounded-2xl border border-canvas-line bg-canvas-card p-4 transition hover:border-cyan/40"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        m.kind === 'daily_habit'
                          ? 'bg-emerald/15 text-emerald-bright'
                          : m.kind === 'robot_edge'
                            ? 'bg-cyan/15 text-cyan-bright'
                            : 'bg-pi/15 text-pi-gold'
                      }`}
                    >
                      {formatKind(m.kind, t)}
                    </span>
                    <div className="flex items-center gap-1.5 text-[11px] font-bold">
                      <span className="text-cyan-bright">+{m.rewardAp} AP</span>
                      <span className="font-medium text-ink-mute">· {t.rewardOnVerify}</span>
                      {m.bountyPi > 0 && (
                        <span className="rounded bg-pi/20 px-1.5 py-0.5 text-pi-gold">
                          {m.bountyPi} π Pool
                        </span>
                      )}
                    </div>
                  </div>

                  <h3 className="mt-2 text-sm font-bold text-ink">{pickLocalized(m.title, locale)}</h3>
                  <p className="mt-1 text-xs leading-relaxed text-ink-mute">
                    {pickLocalized(m.instruction, locale)}
                  </p>

                  <div className="mt-3 flex items-center justify-between border-t border-canvas-line/70 pt-3">
                    <div className="text-[11px] text-ink-mute">
                      {formatViewpoint(m.viewpoint, t)} · {m.completedCount}/{m.targetCount}
                    </div>
                    <button
                      onClick={() => openMissionCapture(m)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan to-emerald px-3 py-1.5 text-xs font-bold text-canvas shadow-sm"
                    >
                      <Play className="h-3.5 w-3.5" />
                      {t.recordOneTake}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 2: 1-HUMAN-1-VOTE VERIFY FEED */}
        {tab === 'feed' && (
          <div className="animate-rise space-y-4">
            <div>
              <h2 className="text-base font-extrabold">{t.feedTitle}</h2>
              <p className="mt-0.5 text-xs text-ink-mute">{t.feedSub}</p>
            </div>

            {(() => {
              const settledVotes = user
                ? clips.filter((c) => c.votedBy[user.uid] && (c.status === 'verified' || c.status === 'rejected'))
                : [];
              const matchedVotes = user
                ? settledVotes.filter(
                    (c) =>
                      (c.votedBy[user.uid] === 'pass' && c.status === 'verified') ||
                      (c.votedBy[user.uid] === 'reject' && c.status === 'rejected'),
                  ).length
                : 0;
              const accuracy = settledVotes.length > 0 ? Math.round((matchedVotes / settledVotes.length) * 100) : null;
              return (
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-xl border border-canvas-line bg-canvas-card px-3 py-2">
                    <p className="text-[10px] text-ink-mute">{t.reviewAccuracyLabel}</p>
                    <p className="text-sm font-extrabold text-emerald-bright">
                      {accuracy !== null ? `${accuracy}%` : '--'}
                    </p>
                  </div>
                  <div className="rounded-xl border border-canvas-line bg-canvas-card px-3 py-2">
                    <p className="text-[10px] text-ink-mute">{t.reviewCountLabel}</p>
                    <p className="text-sm font-extrabold text-cyan-bright">{user?.reviewsDone ?? 0}</p>
                  </div>
                </div>
              );
            })()}

            <div className="flex gap-1.5">
              {(
                [
                  ['all', t.filterAll],
                  ['pending', t.filterPending],
                  ['verified', t.filterVerified],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  onClick={() => setFeedFilter(k)}
                  className={`rounded-full px-3 py-1 text-xs font-semibold ${
                    feedFilter === k
                      ? 'bg-emerald text-canvas'
                      : 'border border-canvas-line bg-canvas-card text-ink-soft'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {filteredClips.length === 0 ? (
              <div className="rounded-2xl border border-canvas-line bg-canvas-card p-6 text-center text-xs text-ink-mute">
                {t.emptyClips}
              </div>
            ) : (
              <div className="space-y-3">
                {filteredClips.map((c) => {
                  const alreadyVoted = Boolean(user && c.votedBy[user.uid]);
                  const isMine = Boolean(user && c.uid === user.uid);
                  return (
                    <div key={c.id} className="rounded-2xl border border-canvas-line bg-canvas-card p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="text-[11px] font-semibold text-ink-mute">@{c.username}</span>
                          <h3 className="text-sm font-bold text-ink">{c.missionTitle}</h3>
                        </div>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            c.status === 'verified'
                              ? 'bg-emerald/15 text-emerald-bright'
                              : c.status === 'rejected'
                                ? 'bg-rose/15 text-rose'
                                : 'bg-amber/15 text-amber'
                          }`}
                        >
                          {c.status === 'verified'
                            ? t.statusVerified
                            : c.status === 'rejected'
                              ? t.statusRejected
                              : t.statusPending}
                        </span>
                      </div>

                      {c.videoUrl ? (
                        <video
                          controls
                          playsInline
                          preload="metadata"
                          poster={c.thumbnailUrl ?? undefined}
                          src={`${c.videoUrl}?token=${encodeURIComponent(getAuthToken() || '')}`}
                          className="mt-2.5 h-44 w-full rounded-xl border border-canvas-line bg-black object-cover"
                        />
                      ) : (
                        c.thumbnailUrl && (
                          <img
                            src={c.thumbnailUrl}
                            alt={c.missionTitle}
                            className="mt-2.5 h-36 w-full rounded-xl border border-canvas-line object-cover"
                          />
                        )
                      )}

                      <div className="mt-2.5 flex flex-wrap gap-1.5 text-[10px]">
                        <span className="rounded bg-canvas-soft px-2 py-0.5 font-semibold text-cyan-bright">
                          {t.qualityScore}: {c.aiQualityScore}/100
                        </span>
                        <span className="rounded bg-canvas-soft px-2 py-0.5 text-ink-soft">
                          {c.durationSec}s · {formatViewpoint(c.viewpoint, t)}
                        </span>
                        <span className="rounded bg-canvas-soft px-2 py-0.5 text-emerald-bright">
                          PII Clean
                        </span>
                      </div>

                      {/* Action Trace Visual Timeline */}
                      <div className="mt-2.5 rounded-xl bg-canvas p-3">
                        <div className="mb-2 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-ink-mute">
                          <span>Action Trace</span>
                          <span className="text-cyan-bright">{c.actionSegments.length} steps</span>
                        </div>
                        <div className="space-y-2 border-l border-cyan/35 pl-3">
                          {c.actionSegments.map((seg, i) => (
                            <div key={i} className="relative flex items-center justify-between gap-2 text-[11px]">
                              <span className="absolute -left-[16px] h-2 w-2 rounded-full bg-cyan-bright ring-2 ring-canvas" />
                              <span className="truncate font-medium text-ink">
                                {seg.action.replace(/_/g, ' ')}
                              </span>
                              <span className="shrink-0 rounded bg-canvas-soft px-1.5 py-0.5 font-mono text-[10px] text-cyan-bright">
                                {seg.t}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>

                      <p className="mt-2 text-xs text-ink-soft">
                        <strong className="text-emerald-bright">{t.coachingTipTitle}:</strong> {c.coachingTip}
                      </p>

                      <div className="mt-3 flex items-center justify-between gap-2 border-t border-canvas-line pt-3">
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] text-ink-mute">
                            {t.consensusStatus}: {c.passVotes} 👍 / {c.rejectVotes} 👎
                          </span>
                          {!isMine && (
                            <button
                              type="button"
                              onClick={() => void handleReportClip(c.id)}
                              className="rounded border border-rose/30 px-1.5 py-0.5 text-[10px] font-semibold text-rose/90 hover:bg-rose/10"
                            >
                              {t.reportUnsafe}
                            </button>
                          )}
                        </div>

                        {isMine ? (
                          <span className="text-[11px] font-semibold text-ink-mute">
                            {t.myClipWaiting}
                          </span>
                        ) : alreadyVoted || c.status !== 'pending' ? (
                          <span className="text-[11px] font-semibold text-emerald-bright">
                            {t.alreadyVoted}
                          </span>
                        ) : (
                          <div className="flex gap-1.5">
                            <button
                              onClick={() => void handleVote(c.id, 'pass')}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald/15 px-2.5 py-1 text-[11px] font-bold text-emerald-bright"
                            >
                              <ThumbsUp className="h-3 w-3" />
                              {t.votePass}
                            </button>
                            <button
                              onClick={() => void handleVote(c.id, 'reject')}
                              className="inline-flex items-center gap-1 rounded-lg bg-rose/15 px-2 py-1 text-[11px] font-semibold text-rose"
                            >
                              <ThumbsDown className="h-3 w-3" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: SOLOHOST / RASPBERRY PI BRIDGE */}
        {tab === 'solohost' && (
          <div className="animate-rise space-y-4">
            <div className="rounded-2xl border border-cyan/30 bg-canvas-card p-4">
              <div className="flex items-center gap-2 text-cyan-bright">
                <Cpu className="h-5 w-5" />
                <h2 className="text-base font-extrabold">{t.solohostTitle}</h2>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-ink-soft">{t.solohostSub}</p>

              <div className="mt-3 grid grid-cols-2 gap-2">
                <div className="rounded-xl bg-canvas p-3">
                  <div className="text-xl font-black text-emerald-bright">
                    {soloHostData?.verifiedCount ?? 0}
                  </div>
                  <div className="text-[10px] text-ink-mute">{t.solohostReadyCount}</div>
                </div>
                <div className="rounded-xl bg-canvas p-3">
                  <div className="text-xs font-bold text-cyan-bright">onetake.om1.v1</div>
                  <div className="mt-1 text-[10px] text-ink-mute">OpenMind OM1 · RPi Ready</div>
                </div>
                {(() => {
                  const verifiedClips = clips.filter((c) => c.status === 'verified');
                  const avgQuality = verifiedClips.length
                    ? Math.round(verifiedClips.reduce((acc, c) => acc + c.aiQualityScore, 0) / verifiedClips.length)
                    : 0;
                  const totalTraces = verifiedClips.reduce((acc, c) => acc + c.actionSegments.length, 0);
                  return (
                    <>
                      <div className="rounded-xl bg-canvas p-3">
                        <div className="text-lg font-black text-cyan-bright">{avgQuality}</div>
                        <div className="text-[10px] text-ink-mute">{t.solohostAvgQuality}</div>
                      </div>
                      <div className="rounded-xl bg-canvas p-3">
                        <div className="text-lg font-black text-amber">{totalTraces}</div>
                        <div className="text-[10px] text-ink-mute">{t.solohostTotalTraces}</div>
                      </div>
                    </>
                  );
                })()}
              </div>

              <div className="mt-3 flex gap-2">
                <button
                  onClick={() => {
                    void navigator.clipboard?.writeText(soloHostApiUrl);
                    setCopiedApi(true);
                    setTimeout(() => setCopiedApi(false), 1800);
                  }}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-canvas-line bg-canvas-soft py-2 text-xs font-bold text-ink"
                >
                  <ClipboardCopy className="h-3.5 w-3.5 text-cyan-bright" />
                  {copiedApi ? t.solohostCopied : t.solohostCopyApi}
                </button>
                <button
                  type="button"
                  onClick={() => void handleDownloadJsonl()}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan to-emerald py-2 text-xs font-bold text-canvas"
                >
                  <Download className="h-3.5 w-3.5" />
                  {t.solohostDownloadJsonl}
                </button>
              </div>

              {soloHostData?.unlocked ? (
                <div className="mt-3 flex items-center gap-2 rounded-xl border border-emerald/40 bg-emerald/10 px-3 py-2 text-xs font-bold text-emerald-bright">
                  <ShieldCheck className="h-4 w-4 shrink-0" />
                  <span>{t.datasetUnlocked}</span>
                </div>
              ) : (
                <div className="mt-3 space-y-2 rounded-xl border border-amber/30 bg-amber/10 p-3">
                  <p className="text-[11px] leading-relaxed text-ink-soft">{t.datasetLockedNotice}</p>
                  <button
                    type="button"
                    onClick={() => void handleBuyDatasetPack()}
                    disabled={busyPay}
                    className="w-full rounded-xl bg-gradient-to-r from-amber to-pi-gold py-2 text-xs font-extrabold text-canvas disabled:opacity-50"
                  >
                    {t.buyDatasetPack}
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={() => setTab('pass')}
                className="mt-2.5 w-full rounded-xl border border-cyan/30 bg-canvas py-2 text-[11px] font-bold text-cyan-bright hover:bg-cyan/10"
              >
                {t.requestCustomData}
              </button>
            </div>

            <div className="rounded-2xl border border-canvas-line bg-canvas-card p-4">
              <div className="mb-2 text-xs font-bold text-ink-soft">{t.solohostPreviewTitle}</div>
              <pre className="max-h-72 overflow-auto rounded-xl bg-canvas p-3 font-mono text-[10px] leading-relaxed text-cyan-bright">
                {JSON.stringify(soloHostData?.records?.slice(0, 2) ?? [], null, 2)}
              </pre>
            </div>
          </div>
        )}

        {/* TAB 4: PRO PASS & CUSTOM MISSION BOUNTY */}
        {tab === 'pass' && (
          <div className="animate-rise space-y-4">
            {/* 30-Day Pro Pass Card */}
            <div className="rounded-2xl border border-pi/40 bg-gradient-to-br from-canvas-card to-amber-soft/25 p-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Award className="h-5 w-5 text-pi-gold" />
                  <h2 className="text-base font-extrabold">{t.passTitle}</h2>
                </div>
                <span className="rounded-full bg-pi/20 px-2.5 py-0.5 text-xs font-extrabold text-pi-gold">
                  {t.passPriceBadge}
                </span>
              </div>
              <p className="mt-1.5 text-xs text-ink-soft">{t.passSub}</p>

              <ul className="mt-3 space-y-1.5">
                {t.passBenefits.map((b, i) => (
                  <li key={i} className="flex items-center gap-2 text-xs text-ink">
                    <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-bright" />
                    <span>{b}</span>
                  </li>
                ))}
              </ul>

              <button
                onClick={() => void handleBuyProPass()}
                disabled={busyPay}
                className="mt-4 w-full rounded-xl bg-gradient-to-r from-amber to-pi-gold py-2.5 text-xs font-extrabold text-canvas shadow-lg shadow-amber/20 disabled:opacity-50"
              >
                {isPro ? t.proExtend : t.buyProPass}
              </button>
            </div>

            {/* Commission Custom Mission */}
            <form
              onSubmit={(e) => void handleLaunchBounty(e)}
              className="rounded-2xl border border-canvas-line bg-canvas-card p-4 space-y-3"
            >
              <div className="flex items-center gap-2">
                <PlusCircle className="h-4 w-4 text-cyan-bright" />
                <h3 className="text-sm font-extrabold">{t.bountyTitle}</h3>
              </div>
              <p className="text-xs text-ink-mute">{t.bountySub}</p>

              <input
                type="text"
                required
                value={bountyTitle}
                onChange={(e) => setBountyTitle(e.target.value)}
                placeholder={t.bountyInputTitle}
                className="w-full rounded-xl border border-canvas-line bg-canvas px-3 py-2 text-xs text-ink placeholder:text-ink-mute focus:border-cyan focus:outline-none"
              />
              <input
                type="text"
                required
                value={bountyInstr}
                onChange={(e) => setBountyInstr(e.target.value)}
                placeholder={t.bountyInputInstr}
                className="w-full rounded-xl border border-canvas-line bg-canvas px-3 py-2 text-xs text-ink placeholder:text-ink-mute focus:border-cyan focus:outline-none"
              />

              <div className="flex gap-2">
                {(['egocentric_hand', 'static_third_person'] as const).map((vp) => (
                  <button
                    type="button"
                    key={vp}
                    onClick={() => setBountyVp(vp)}
                    className={`flex-1 rounded-xl py-1.5 text-[11px] font-semibold ${
                      bountyVp === vp
                        ? 'bg-cyan/20 text-cyan-bright border border-cyan/50'
                        : 'border border-canvas-line bg-canvas text-ink-mute'
                    }`}
                  >
                    {formatViewpoint(vp, t)}
                  </button>
                ))}
              </div>

              <div>
                <p className="mb-1.5 text-[11px] font-semibold text-ink-soft">{t.bountyBudgetLabel}</p>
                <div className="grid grid-cols-4 gap-1.5">
                  {([1, 2, 5, 10] as const).map((pi) => (
                    <button
                      type="button"
                      key={pi}
                      onClick={() => setBountyPi(pi)}
                      className={`rounded-xl py-1.5 text-xs font-bold transition ${
                        bountyPi === pi
                          ? 'bg-pi/20 text-pi-gold border border-pi/50'
                          : 'border border-canvas-line bg-canvas text-ink-mute'
                      }`}
                    >
                      {pi} π
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="submit"
                disabled={busyPay}
                className="w-full rounded-xl bg-canvas-soft border border-cyan/40 py-2 text-xs font-bold text-cyan-bright hover:bg-cyan/10 disabled:opacity-50"
              >
                {t.bountySubmitWithPi(bountyPi)}
              </button>
            </form>

            {/* Recent Ledger */}
            {ledger.length > 0 && (
              <div className="rounded-2xl border border-canvas-line bg-canvas-card p-4">
                <h3 className="mb-2 text-xs font-bold text-ink-soft">{t.ledgerTitle}</h3>
                <div className="space-y-2">
                  {ledger.slice(0, 6).map((row) => (
                    <div key={row.id} className="flex items-center justify-between text-xs">
                      <span className="truncate text-ink-soft">{row.memo}</span>
                      <span className="shrink-0 font-bold text-cyan-bright">
                        {row.amountPi !== 0 ? `${row.amountPi} π` : `+${row.amountAp} AP`}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex justify-center gap-4 pt-2 text-[11px] text-ink-mute">
              <Link href="/privacy" className="hover:text-ink">
                {t.privacyLink}
              </Link>
              <Link href="/terms" className="hover:text-ink">
                {t.termsLink}
              </Link>
            </div>
          </div>
        )}
      </main>

      {/* Capture / Upload Drawer Modal */}
      {activeMission && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-sm">
          <div className="max-h-[88vh] w-full max-w-md overflow-y-auto rounded-t-3xl border-t border-canvas-line bg-[#121826] p-5 pb-10">
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-cyan-bright">
                  {formatKind(activeMission.kind, t)}
                </span>
                <h3 className="text-base font-extrabold">{pickLocalized(activeMission.title, locale)}</h3>
              </div>
              <button
                onClick={closeCaptureModal}
                className="rounded-full bg-canvas-soft p-1.5 text-ink-mute"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {!latestClip ? (
              <div className="mt-4 space-y-3">
                {/* 3-Step Visual Stepper */}
                <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-canvas p-1.5 text-center text-[10px] font-bold">
                  <div className="rounded-lg bg-emerald/15 py-1 text-emerald-bright">1. Viewpoint ✓</div>
                  <div
                    className={`rounded-lg py-1 ${
                      videoSelectedName ? 'bg-emerald/15 text-emerald-bright' : 'bg-cyan/15 text-cyan-bright'
                    }`}
                  >
                    2. Clip {videoSelectedName ? '✓' : '•'}
                  </div>
                  <div
                    className={`rounded-lg py-1 ${
                      videoSelectedName && consentChecked ? 'bg-cyan/15 text-cyan-bright' : 'text-ink-mute'
                    }`}
                  >
                    3. Submit
                  </div>
                </div>

                <div className="rounded-2xl border border-canvas-line bg-canvas p-3">
                  <div className="mb-1.5 text-xs font-bold text-emerald-bright">{t.uploadTitle}</div>
                  <ul className="space-y-1 text-[11px] text-ink-soft">
                    <li>• {t.ruleNoCut}</li>
                    <li>• {t.ruleViewpoint}</li>
                    <li>• {t.rulePrivacy}</li>
                  </ul>
                  <div className="mt-2 flex flex-wrap gap-1.5 border-t border-canvas-line/70 pt-2 text-[10px] text-cyan-bright">
                    <span className="rounded bg-canvas-soft px-1.5 py-0.5">4–20s (5–15s rec.)</span>
                    <span className="rounded bg-canvas-soft px-1.5 py-0.5">Glare &lt;25%</span>
                    <span className="rounded bg-canvas-soft px-1.5 py-0.5">Shake &lt;48 OK</span>
                    <span className="rounded bg-canvas-soft px-1.5 py-0.5">Pass 80+</span>
                  </div>
                </div>

                <div className="flex gap-2">
                  {(['egocentric_hand', 'static_third_person'] as const).map((vp) => (
                    <button
                      type="button"
                      key={vp}
                      onClick={() => setViewpoint(vp)}
                      className={`flex-1 rounded-xl py-2 text-[11px] font-semibold ${
                        viewpoint === vp
                          ? 'border border-cyan bg-cyan/15 text-cyan-bright'
                          : 'border border-canvas-line bg-canvas text-ink-mute'
                      }`}
                    >
                      {formatViewpoint(vp, t)}
                    </button>
                  ))}
                </div>

                {camOpen && (
                  <div className="space-y-2 rounded-2xl border border-cyan/40 bg-black p-2.5">
                    <div className="relative overflow-hidden rounded-xl">
                      <video
                        ref={liveVideoRef}
                        playsInline
                        muted
                        autoPlay
                        className="h-48 w-full bg-black object-cover"
                      />
                      {/* 촬영 가이드 프레임 */}
                      <div className="pointer-events-none absolute inset-3 rounded-lg border border-dashed border-cyan/70" />
                      <div className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-black/70 px-2.5 py-0.5 text-[10px] font-semibold text-cyan-bright">
                        Hands &amp; Object inside box · Avoid glare
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold text-cyan-bright">
                        {recording ? `● REC ${recSec}s / 18s` : 'Ready (5–15s)'}
                      </span>
                      <div className="flex gap-1.5">
                        {!recording && (
                          <button
                            type="button"
                            onClick={() => void startInAppCamera(facing === 'environment' ? 'user' : 'environment')}
                            className="rounded-lg border border-cyan/40 px-2 py-1 text-[11px] font-semibold text-cyan-bright"
                          >
                            {facing === 'environment' ? 'Front' : 'Back'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={stopInAppCamera}
                          className="rounded-lg border border-canvas-line px-2.5 py-1 text-[11px] font-semibold text-ink-mute"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={toggleRecording}
                          className={`rounded-lg px-3 py-1 text-xs font-extrabold ${
                            recording ? 'bg-rose text-white' : 'bg-emerald text-canvas'
                          }`}
                        >
                          {recording ? 'Stop (4s+)' : 'Start REC'}
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-2">
                  {!camOpen && (
                    <button
                      type="button"
                      onClick={() => void startInAppCamera()}
                      className="flex items-center justify-center gap-2 rounded-xl bg-cyan/15 border border-cyan/50 py-2.5 text-xs font-bold text-cyan-bright"
                    >
                      <Video className="h-4 w-4" />
                      {t.recordOneTake}
                    </button>
                  )}

                  {/* capture 속성 제거 + sr-only + label 직접 연결 (Pi Browser / Android WebView 호환) */}
                  <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-cyan/50 bg-cyan/5 py-3 text-xs font-bold text-cyan-bright">
                    <input
                      type="file"
                      accept="video/*"
                      onChange={(e) => void handleVideoPick(e)}
                      className="sr-only"
                    />
                    <Upload className="h-4 w-4" />
                    <span>{videoSelectedName ? `${videoSelectedName} (${durationSec}s)` : t.selectVideo}</span>
                  </label>

                  {/* 샘플 클립은 실제 촬영이 아니므로 로컬 개발에서만 노출 (보상 어뷰징 방지) */}
                  {DEMO_MODE_ALLOWED && (
                    <button
                      type="button"
                      onClick={handleUseSampleClip}
                      className="flex items-center justify-center gap-1.5 rounded-xl border border-canvas-line bg-canvas-soft py-2 text-[11px] font-semibold text-ink-soft"
                    >
                      <Film className="h-3.5 w-3.5 text-emerald-bright" />
                      {t.useSampleDemo}
                    </button>
                  )}
                </div>

                {thumbUrl && (
                  <img
                    src={thumbUrl}
                    alt="Preview"
                    className="h-32 w-full rounded-xl border border-canvas-line object-cover"
                  />
                )}

                <label className="flex items-start gap-2 text-[11px] text-ink-soft">
                  <input
                    type="checkbox"
                    checked={consentChecked}
                    onChange={(e) => setConsentChecked(e.target.checked)}
                    className="mt-0.5 accent-cyan"
                  />
                  <span>{t.consentLicense}</span>
                </label>

                <button
                  type="button"
                  onClick={() => void handleSubmitClip()}
                  disabled={analyzing || !videoSelectedName}
                  className="w-full rounded-xl bg-gradient-to-r from-cyan to-emerald py-3 text-xs font-extrabold text-canvas disabled:opacity-40"
                >
                  {analyzing ? t.analyzing : t.analyzeSubmit}
                </button>
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                <div
                  className={`flex items-center justify-between rounded-2xl border p-3 ${
                    latestClip.status === 'rejected' ? 'border-rose/40 bg-rose/10' : 'border-emerald/40 bg-emerald/10'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <Activity
                      className={`h-4 w-4 ${latestClip.status === 'rejected' ? 'text-rose' : 'text-emerald-bright'}`}
                    />
                    <span
                      className={`text-xs font-bold ${latestClip.status === 'rejected' ? 'text-rose' : 'text-emerald-bright'}`}
                    >
                      {t.qualityScore}
                    </span>
                  </div>
                  <span
                    className={`text-lg font-black ${latestClip.status === 'rejected' ? 'text-rose' : 'text-emerald-bright'}`}
                  >
                    {latestClip.aiQualityScore} / 100
                  </span>
                </div>

                <p
                  className={`rounded-xl p-3 text-xs leading-relaxed ${
                    latestClip.status === 'rejected'
                      ? 'border border-rose/30 bg-rose/5 text-rose'
                      : 'border border-cyan/30 bg-cyan/5 text-cyan-bright'
                  }`}
                >
                  {latestClip.status === 'rejected'
                    ? t.clipRejectedQuality
                    : t.clipPendingReward.replace('{ap}', String(latestClip.rewardAp ?? 0))}
                </p>

                <div className="rounded-xl bg-canvas p-3">
                  <div className="mb-1 text-[10px] font-bold uppercase text-ink-mute">
                    {t.actionTraceTitle}
                  </div>
                  <div className="space-y-1 font-mono text-[11px] text-cyan-bright">
                    {latestClip.actionSegments.map((s, idx) => (
                      <div key={idx} className="flex justify-between">
                        <span>{s.t}</span>
                        <span>{s.action}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-xl border border-canvas-line bg-canvas-soft p-3 text-xs text-ink">
                  <div className="font-bold text-emerald-bright">{t.coachingTipTitle}</div>
                  <p className="mt-1 text-ink-soft">{latestClip.coachingTip}</p>
                </div>

                <button
                  onClick={() => {
                    setActiveMission(null);
                    setTab('feed');
                  }}
                  className="w-full rounded-xl bg-cyan py-2.5 text-xs font-extrabold text-canvas"
                >
                  {t.navFeed} →
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Bottom 4-Tab Navigation — 안드로이드 시스템 내비게이션 바 위로 여유 있게 배치 */}
      <nav className="fixed bottom-0 left-1/2 z-40 w-full max-w-md -translate-x-1/2 border-t border-canvas-line bg-[#0B0F17] px-2 pb-12 pt-2 shadow-[0_-8px_24px_rgba(0,0,0,0.75)]">
        <div className="grid grid-cols-4 gap-1">
          {(
            [
              ['missions', t.navMissions, Video],
              ['feed', t.navFeed, CheckCircle2],
              ['solohost', t.navSoloHost, Cpu],
              ['pass', t.navPass, Award],
            ] as const
          ).map(([id, label, Icon]) => {
            const active = tab === id;
            return (
              <button
                key={id}
                onClick={() => setTab(id)}
                className={`relative flex flex-col items-center justify-center rounded-xl py-1.5 transition ${
                  active ? 'bg-cyan/15 text-cyan-bright' : 'text-ink-soft/80 hover:text-ink'
                }`}
              >
                {active && <span className="mb-0.5 h-0.5 w-6 rounded-full bg-cyan-bright" />}
                <Icon className="h-4 w-4" />
                <span className="mt-0.5 text-[10px] font-semibold">{label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
