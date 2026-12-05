'use client';

import React, { useState, useEffect, useRef } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faBell, faCheckCircle, faSpinner, faCopy } from '@fortawesome/free-solid-svg-icons';

interface OrderPushPromptProps {
  orderNumber: string;
}

const PUSH_ORDERS_STORAGE_KEY = 'bibi_push_orders';

function urlBase64ToUint8Array(base64String: string) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms);
    promise
      .then((val) => {
        clearTimeout(timer);
        resolve(val);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

async function waitForActiveWorker(reg: ServiceWorkerRegistration, timeoutMs = 4000): Promise<ServiceWorkerRegistration> {
  if (reg.active) return reg;
  const worker = reg.installing || reg.waiting;
  if (!worker) return reg;

  await withTimeout(
    new Promise<void>((resolve) => {
      if (worker.state === 'activated') {
        resolve();
        return;
      }
      const onChange = () => {
        if (worker.state === 'activated' || reg.active) {
          worker.removeEventListener('statechange', onChange);
          resolve();
        }
      };
      worker.addEventListener('statechange', onChange);
    }),
    timeoutMs,
    'Service Worker ใช้เวลาเปิดนานเกินไป กรุณาลองใหม่อีกครั้ง'
  );
  return reg;
}

export default function OrderPushPrompt({ orderNumber }: OrderPushPromptProps) {
  const [supported, setSupported] = useState(false);
  const [isInAppBrowser, setIsInAppBrowser] = useState(false);
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showCopyLink, setShowCopyLink] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const swRegRef = useRef<ServiceWorkerRegistration | null>(null);
  const publicKeyRef = useRef<string>(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || '');

  useEffect(() => {
    if (typeof window === 'undefined' || !orderNumber) return;

    const ua = navigator.userAgent || '';
    const inApp = /FBAN|FBAV|Instagram|Line\/|MicroMessenger/i.test(ua);
    setIsInAppBrowser(inApp);

    const isPushSupported =
      'Notification' in window && 'serviceWorker' in navigator && 'PushManager' in window;
    setSupported(isPushSupported);

    if (!isPushSupported) return;

    try {
      const saved: string[] = JSON.parse(localStorage.getItem(PUSH_ORDERS_STORAGE_KEY) || '[]');
      if (saved.includes(orderNumber) && Notification.permission === 'granted') {
        setIsSubscribed(true);
      }
    } catch {
      // Ignore storage errors
    }

    // Pre-warm Service Worker & VAPID public key on mount for instant tap response (<0.5s)
    navigator.serviceWorker
      .register('/sw.js')
      .then((reg) => {
        swRegRef.current = reg;
        reg.update().catch(() => {});
      })
      .catch(() => {});

    if (!publicKeyRef.current) {
      fetch('/api/push/subscribe')
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (data?.publicKey) publicKeyRef.current = data.publicKey;
        })
        .catch(() => {});
    }
  }, [orderNumber]);

  const handleCopyCurrentLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      // Fallback ignored
    }
  };

  const handleEnablePush = async () => {
    if (!supported || isLoading) return;
    setIsLoading(true);
    setErrorMsg(null);
    setShowCopyLink(false);

    try {
      if (isInAppBrowser) {
        setShowCopyLink(true);
        throw new Error('เบราว์เซอร์ในแอป (IG/LINE) ไม่รองรับแจ้งเตือน กรุณาเปิดผ่าน Google Chrome หรือ Safari ค่ะ');
      }

      // 1. Check current permission first before prompting
      let permission: NotificationPermission = Notification.permission;
      if (permission === 'denied') {
        setShowCopyLink(true);
        throw new Error('การแจ้งเตือนถูกปิดไว้ในเบราว์เซอร์ กรุณาเปิดสิทธิ์ที่ไอคอนแม่กุญแจ หรือเปิดผ่าน Google Chrome ค่ะ');
      }
      if (permission === 'default') {
        try {
          permission = await withTimeout(
            Notification.requestPermission(),
            6000,
            'เบราว์เซอร์นี้ไม่แสดงหน้าต่างขอสิทธิ์แจ้งเตือน กรุณาเปิดผ่าน Google Chrome เพื่อรับการแจ้งเตือนค่ะ'
          );
        } catch (permErr) {
          setShowCopyLink(true);
          throw permErr;
        }
      }
      if (permission !== 'granted') {
        setErrorMsg('กรุณาอนุญาตการแจ้งเตือนในการตั้งค่าเบราว์เซอร์เพื่อรับอัปเดตสถานะ');
        setIsLoading(false);
        return;
      }

      // 2. Get or register Service Worker + fetch VAPID key in parallel
      const [reg, publicKey] = await Promise.all([
        (async () => {
          const existing =
            swRegRef.current ||
            (await withTimeout(navigator.serviceWorker.getRegistration('/'), 3000, 'Service Worker timeout')) ||
            (await withTimeout(navigator.serviceWorker.register('/sw.js'), 4000, 'Service Worker register timeout'));
          swRegRef.current = existing;
          return waitForActiveWorker(existing, 4000);
        })(),
        (async () => {
          if (publicKeyRef.current) return publicKeyRef.current;
          const keyRes = await withTimeout(
            fetch('/api/push/subscribe'),
            5000,
            'เชื่อมต่อเซิร์ฟเวอร์ล่าช้า กรุณาลองใหม่'
          );
          if (keyRes.ok) {
            const keyData = await keyRes.json();
            publicKeyRef.current = keyData.publicKey || '';
          }
          return publicKeyRef.current;
        })(),
      ]);

      if (!publicKey) {
        throw new Error('ระบบแจ้งเตือนยังไม่พร้อมใช้งานชั่วคราว');
      }

      // 3. Subscribe to PushManager with timeout guard
      let subscription = await withTimeout(
        reg.pushManager.getSubscription(),
        3000,
        'ไม่สามารถตรวจสอบสถานะแจ้งเตือนได้'
      );
      if (!subscription) {
        subscription = await withTimeout(
          reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: urlBase64ToUint8Array(publicKey),
          }),
          6000,
          'อุปกรณ์นี้หรือเครือข่ายกำลังบล็อกบริการ Push กรุณาลองผ่าน Chrome หรือ Wi-Fi/5G ค่ะ'
        );
      }

      // 4. Save subscription tied to this specific order
      const res = await withTimeout(
        fetch('/api/push/subscribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            subscription: subscription.toJSON(),
            orderNumber,
          }),
        }),
        6000,
        'บันทึกข้อมูลล่าช้า กรุณาลองใหม่อีกครั้ง'
      );

      if (!res.ok) {
        throw new Error('ไม่สามารถบันทึกการรับแจ้งเตือนได้');
      }

      try {
        const saved: string[] = JSON.parse(localStorage.getItem(PUSH_ORDERS_STORAGE_KEY) || '[]');
        if (!saved.includes(orderNumber)) {
          saved.push(orderNumber);
          localStorage.setItem(PUSH_ORDERS_STORAGE_KEY, JSON.stringify(saved.slice(-20)));
        }
      } catch {
        // Ignore storage errors
      }

      setIsSubscribed(true);
    } catch (err: any) {
      console.error('Order push subscribe failed:', err);
      setErrorMsg(err?.message || 'ไม่สามารถเปิดรับแจ้งเตือนได้');
    } finally {
      setIsLoading(false);
    }
  };

  if (!supported) {
    return null;
  }

  if (isSubscribed) {
    return (
      <div className="p-3.5 rounded-2xl bg-emerald-50/80 border border-emerald-200/80 flex items-center gap-3 text-left">
        <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
          <FontAwesomeIcon icon={faCheckCircle} className="w-4 h-4" />
        </div>
        <div className="text-xs">
          <p className="font-semibold text-emerald-900">
            เปิดรับแจ้งเตือนสถานะออเดอร์ #{orderNumber} แล้ว
          </p>
          <p className="text-emerald-700 mt-0.5">
            เมื่อร้านอัปเดตสถานะขนมหรือการจัดส่ง ระบบจะแจ้งเตือนมาที่อุปกรณ์นี้ทันทีค่ะ
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-left">
      <div className="flex items-start sm:items-center gap-3">
        <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0 mt-0.5 sm:mt-0">
          <FontAwesomeIcon icon={faBell} className="w-4 h-4" />
        </div>
        <div>
          <p className="text-xs sm:text-sm font-semibold text-stone-900">
            รับแจ้งเตือนเมื่อร้านอัปเดตสถานะออเดอร์ #{orderNumber}
          </p>
          <p className="text-[11px] sm:text-xs text-stone-600 mt-0.5">
            แจ้งเตือนเฉพาะออเดอร์นี้บนอุปกรณ์ของคุณเมื่อร้านยืนยันยอด เริ่มอบ หรือจัดส่งแล้ว
          </p>
          {errorMsg && (
            <div className="mt-1.5 space-y-1.5">
              <p className="text-[11px] text-rose-600 leading-snug">{errorMsg}</p>
              {showCopyLink && (
                <button
                  type="button"
                  onClick={handleCopyCurrentLink}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-stone-300 text-[11px] font-medium text-stone-800 hover:bg-stone-50 transition-colors cursor-pointer"
                >
                  <FontAwesomeIcon icon={faCopy} className="w-3 h-3 text-stone-600" />
                  <span>{copiedLink ? 'คัดลอกลิงก์แล้ว! นำไปวางใน Chrome ได้เลย' : 'คัดลอกลิงก์เพื่อเปิดใน Chrome'}</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      <button
        type="button"
        onClick={handleEnablePush}
        disabled={isLoading}
        className="px-4 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 text-[#FAF7F2] text-xs font-medium transition-colors shrink-0 flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
      >
        <FontAwesomeIcon
          icon={isLoading ? faSpinner : faBell}
          className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`}
        />
        <span>{isLoading ? 'กำลังเปิด...' : 'เปิดรับแจ้งเตือน'}</span>
      </button>
    </div>
  );
}
