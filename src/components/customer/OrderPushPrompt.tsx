'use client';

import React, { useState, useEffect } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faBell, faCheckCircle, faSpinner } from '@fortawesome/free-solid-svg-icons';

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

export default function OrderPushPrompt({ orderNumber }: OrderPushPromptProps) {
  const [supported, setSupported] = useState(false);
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || !orderNumber) return;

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
  }, [orderNumber]);

  const handleEnablePush = async () => {
    if (!supported || isLoading) return;
    setIsLoading(true);
    setErrorMsg(null);

    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setErrorMsg('กรุณาอนุญาตการแจ้งเตือนในการตั้งค่าเบราว์เซอร์เพื่อรับอัปเดตสถานะ');
        setIsLoading(false);
        return;
      }

      const registration = await navigator.serviceWorker.register('/sw.js');
      await navigator.serviceWorker.ready;

      let publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || '';
      if (!publicKey) {
        const keyRes = await fetch('/api/push/subscribe');
        if (keyRes.ok) {
          const keyData = await keyRes.json();
          publicKey = keyData.publicKey || '';
        }
      }

      if (!publicKey) {
        throw new Error('ระบบแจ้งเตือนยังไม่พร้อมใช้งานชั่วคราว');
      }

      let subscription = await registration.pushManager.getSubscription();
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(publicKey),
        });
      }

      const res = await fetch('/api/push/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subscription: subscription.toJSON(),
          orderNumber,
        }),
      });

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
          {errorMsg && <p className="text-[11px] text-rose-600 mt-1">{errorMsg}</p>}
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
