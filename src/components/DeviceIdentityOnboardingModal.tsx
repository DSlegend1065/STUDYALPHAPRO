import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import { BellRing, Calendar, Camera, Check, Loader2, ShieldCheck, User } from 'lucide-react';
import { useModalScrollLock } from '../utils/useModalScrollLock';
import { AdminImageCropperModal } from './AdminImageCropperModal';
import {
  PRESET_AVATARS,
  generatePresetAvatarDataUrl,
  isDefaultHardwareDisplayName
} from '../services/deviceProfileService';
import { registerCompletedOnboardingProfile } from '../services/deviceIdentityGuard';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';
import { useStudy } from '../context/StudyContext';

interface DeviceIdentityOnboardingModalProps {
  isOpen: boolean;
  onCompleted: () => void;
  onProxyBlocked?: (reasons: string[]) => void;
}

export const DeviceIdentityOnboardingModal: React.FC<DeviceIdentityOnboardingModalProps> = ({
  isOpen,
  onCompleted,
  onProxyBlocked
}) => {
  useModalScrollLock(isOpen);
  const { soundEnabled, hapticsEnabled, showToast } = useStudy();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [nickname, setNickname] = useState<string>('');
  const [age, setAge] = useState<string>('');
  const [selectedPresetId, setSelectedPresetId] = useState<string>(PRESET_AVATARS[0].id);
  const [customPhotoDataUrl, setCustomPhotoDataUrl] = useState<string | null>(null);
  const [previewPhotoDataUrl, setPreviewPhotoDataUrl] = useState<string>(() =>
    generatePresetAvatarDataUrl(PRESET_AVATARS[0].id, 'SA')
  );
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [isSaving, setIsSaving] = useState<boolean>(false);

  const [rawCropSrc, setRawCropSrc] = useState<string>('');
  const [isCropperOpen, setIsCropperOpen] = useState<boolean>(false);

  // Keep preset avatar JPEG synced with nickname initials whenever a preset is active
  useEffect(() => {
    if (customPhotoDataUrl) {
      setPreviewPhotoDataUrl(customPhotoDataUrl);
      return;
    }
    const generated = generatePresetAvatarDataUrl(selectedPresetId, nickname);
    if (generated) {
      setPreviewPhotoDataUrl(generated);
    }
  }, [selectedPresetId, nickname, customPhotoDataUrl]);

  const handleSelectPreset = (presetId: string) => {
    playSound('click', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    setCustomPhotoDataUrl(null);
    setSelectedPresetId(presetId);
    setErrorMsg('');
  };

  const handlePickFile = () => {
    playSound('click', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    fileInputRef.current?.click();
  };

  const handleFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      showToast('Please select an image file for your profile picture.', 'error');
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      showToast('Image is too large. Choose a photo under 12 MB.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string' && reader.result.startsWith('data:image/')) {
        setRawCropSrc(reader.result);
        setIsCropperOpen(true);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;

    const cleanName = nickname.trim();
    if (cleanName.length < 2) {
      setErrorMsg('Please enter your nickname (at least 2 characters).');
      return;
    }
    if (isDefaultHardwareDisplayName(cleanName)) {
      setErrorMsg('Please choose your own nickname rather than a generic device model name.');
      return;
    }

    const parsedAge = Number(age.trim());
    if (!Number.isInteger(parsedAge) || parsedAge < 5 || parsedAge > 100) {
      setErrorMsg('Please enter your valid age (between 5 and 100).');
      return;
    }

    const finalDp =
      customPhotoDataUrl ||
      previewPhotoDataUrl ||
      generatePresetAvatarDataUrl(selectedPresetId, cleanName);

    if (!finalDp || !finalDp.startsWith('data:image/')) {
      setErrorMsg('Please choose or upload your profile picture.');
      return;
    }

    setErrorMsg('');
    setIsSaving(true);
    playSound('click', soundEnabled);

    try {
      const res = await registerCompletedOnboardingProfile({
        displayName: cleanName,
        age: parsedAge,
        photoDataUrl: finalDp
      });
      if (!res.ok) {
        if (res.proxyBlocked) {
          onProxyBlocked?.([res.error || 'Proxy or VPN connection blocked.']);
          return;
        }
        setErrorMsg(res.error || 'Could not save your profile right now.');
        return;
      }
      playSound('success', soundEnabled);
      triggerHaptic('success', hapticsEnabled);
      showToast(`Welcome, ${cleanName}! Profile saved to your device.`, 'success');
      onCompleted();
    } catch {
      setErrorMsg('Network hiccup while saving. Please try again.');
    } finally {
      setIsSaving(false);
    }
  };

  if (!isOpen) return null;

  const modalNode = (
    <>
      <div
        data-modal="true"
        data-modal-root="true"
        className="fixed inset-0 z-[2147483646] flex items-center justify-center bg-slate-950/55 backdrop-blur-md p-4 overflow-y-auto overscroll-contain"
      >
        <motion.form
          onSubmit={handleSubmit}
          initial={{ opacity: 0, scale: 0.94, y: 16 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          data-modal-card="true"
          className="relative w-full max-w-[410px] rounded-[28px] bg-white border border-sky-200/90 shadow-[0_28px_70px_-14px_rgba(15,23,42,0.38)] overflow-hidden text-slate-900"
        >
          {/* Notification-style top banner */}
          <div className="bg-gradient-to-r from-sky-50 via-blue-50/80 to-sky-50 px-5 pt-4 pb-3.5 border-b border-sky-100 flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-sky-500 to-blue-600 text-white flex items-center justify-center shrink-0 shadow-sm">
              <BellRing className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-[15px] font-extrabold tracking-tight text-slate-900 leading-tight">
                Set Up Your Student Profile
              </h2>
              <p className="text-[12px] font-medium text-slate-600 leading-snug mt-0.5">
                One-time device registration · You won&apos;t be asked again
              </p>
            </div>
          </div>

          <div className="px-5 py-5 space-y-4">
            {/* Circular DP Preview + Upload Button */}
            <div className="flex flex-col items-center gap-3">
              <div className="relative">
                <button
                  type="button"
                  onClick={handlePickFile}
                  aria-label="Upload profile picture"
                  className="no-liquid group relative w-24 h-24 rounded-full overflow-hidden border-[3px] border-sky-500/80 bg-slate-100 shadow-lg cursor-pointer transition-transform active:scale-95"
                >
                  {previewPhotoDataUrl ? (
                    <img
                      src={previewPhotoDataUrl}
                      alt="Selected profile picture"
                      className="w-full h-full object-cover object-center"
                    />
                  ) : (
                    <User className="w-8 h-8 text-slate-400" />
                  )}
                  <span className="absolute inset-0 bg-black/0 group-hover:bg-black/35 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                    <Camera className="w-6 h-6 text-white" />
                  </span>
                </button>
                <button
                  type="button"
                  onClick={handlePickFile}
                  aria-label="Upload photo from gallery"
                  className="no-liquid absolute -bottom-1 -right-1 w-8 h-8 rounded-full bg-blue-600 hover:bg-blue-500 text-white border-2 border-white flex items-center justify-center shadow-md cursor-pointer"
                >
                  <Camera className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* 6 Quick Preset DPs + Custom Upload Trigger */}
              <div className="w-full space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 px-0.5">
                  <span>Pick a DP or upload photo</span>
                  <button
                    type="button"
                    onClick={handlePickFile}
                    className="no-liquid text-blue-600 hover:text-blue-700 font-bold cursor-pointer"
                  >
                    Upload Photo
                  </button>
                </div>
                <div className="grid grid-cols-6 gap-2">
                  {PRESET_AVATARS.map((preset) => {
                    const isSelected = !customPhotoDataUrl && selectedPresetId === preset.id;
                    const initials = nickname.trim().replace(/[^a-zA-Z0-9]/g, '').slice(0, 2).toUpperCase();
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => handleSelectPreset(preset.id)}
                        title={preset.label}
                        aria-label={`Select ${preset.label} DP`}
                        style={{
                          backgroundImage: `linear-gradient(135deg, ${preset.from}, ${preset.to})`
                        }}
                        className={`no-liquid aspect-square rounded-full flex items-center justify-center text-white text-xs font-extrabold cursor-pointer transition-all ${
                          isSelected
                            ? 'ring-2 ring-blue-600 ring-offset-2 scale-105 shadow-md'
                            : 'opacity-85 hover:opacity-100 hover:scale-105'
                        }`}
                      >
                        {initials || preset.glyph}
                      </button>
                    );
                  })}
                </div>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleFileSelected}
                className="hidden"
              />
            </div>

            {/* Nickname + Age Inputs */}
            <div className="grid grid-cols-[1fr_104px] gap-2.5">
              <div className="space-y-1">
                <label
                  htmlFor="sapro-onboard-nickname"
                  className="block text-xs font-bold text-slate-700"
                >
                  Nickname
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="sapro-onboard-nickname"
                    type="text"
                    required
                    value={nickname}
                    onChange={(e) => {
                      setNickname(e.target.value);
                      if (errorMsg) setErrorMsg('');
                    }}
                    maxLength={40}
                    placeholder="e.g. Aarav"
                    className="w-full h-11 pl-9 pr-3 rounded-2xl bg-slate-50 border border-slate-200 focus:border-blue-500 focus:bg-white text-sm font-semibold text-slate-900 placeholder:text-slate-400 outline-none transition"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="sapro-onboard-age"
                  className="block text-xs font-bold text-slate-700"
                >
                  Age
                </label>
                <div className="relative">
                  <Calendar className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="sapro-onboard-age"
                    type="number"
                    required
                    min={5}
                    max={100}
                    inputMode="numeric"
                    value={age}
                    onChange={(e) => {
                      setAge(e.target.value);
                      if (errorMsg) setErrorMsg('');
                    }}
                    placeholder="15"
                    className="w-full h-11 pl-9 pr-2.5 rounded-2xl bg-slate-50 border border-slate-200 focus:border-blue-500 focus:bg-white text-sm font-semibold text-slate-900 placeholder:text-slate-400 outline-none transition"
                  />
                </div>
              </div>
            </div>

            {errorMsg && (
              <p className="text-xs font-semibold text-rose-600 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
                {errorMsg}
              </p>
            )}

            <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>Your DP &amp; nickname stay locked to this device cleanly.</span>
            </div>

            <button
              type="submit"
              disabled={isSaving}
              className="no-liquid w-full h-11 rounded-2xl bg-gradient-to-r from-sky-500 to-blue-600 hover:brightness-105 active:scale-[0.985] text-white text-sm font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer transition shadow-md disabled:opacity-60"
            >
              {isSaving ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Check className="w-4 h-4" />
              )}
              <span>{isSaving ? 'Saving Profile...' : 'Save & Continue'}</span>
            </button>
          </div>
        </motion.form>
      </div>

      <AdminImageCropperModal
        isOpen={isCropperOpen}
        imageSrc={rawCropSrc}
        title="Crop Your DP"
        defaultAspect="1:1"
        onCancel={() => {
          setIsCropperOpen(false);
          setRawCropSrc('');
        }}
        onApply={(croppedDataUrl) => {
          setCustomPhotoDataUrl(croppedDataUrl);
          setPreviewPhotoDataUrl(croppedDataUrl);
          setIsCropperOpen(false);
          setRawCropSrc('');
          playSound('success', soundEnabled);
        }}
      />
    </>
  );

  return typeof document !== 'undefined' ? createPortal(modalNode, document.body) : modalNode;
};
