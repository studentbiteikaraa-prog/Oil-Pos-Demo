import React, { useEffect, useRef, useState } from 'react';
import { Camera, X, ScanBarcode, Keyboard } from 'lucide-react';
import './ProductScanner.css';

interface ProductScannerProps {
  isOpen: boolean;
  onClose: () => void;
  onScan: (code: string) => void;
  title?: string;
}

/**
 * Supports:
 * 1) Camera barcode / QR scanning via native BarcodeDetector API (Chrome/Edge/Android)
 * 2) USB / Bluetooth plug-and-play keyboard-wedge scanner input
 * 3) Manual SKU / barcode entry fallback
 */
export const ProductScanner: React.FC<ProductScannerProps> = ({
  isOpen,
  onClose,
  onScan,
  title = 'Scan Barcode / QR Code',
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const [manualCode, setManualCode] = useState('');
  const [camStatus, setCamStatus] = useState<'idle' | 'active' | 'unsupported' | 'denied'>('idle');

  const stopCamera = () => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => {
    if (!isOpen) {
      stopCamera();
      return;
    }

    let cancelled = false;
    const startCamera = async () => {
      const Detector = (window as any).BarcodeDetector;
      if (!navigator.mediaDevices?.getUserMedia || !Detector) {
        setCamStatus('unsupported');
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        setCamStatus('active');

        const detector = new Detector({
          formats: ['ean_13', 'ean_8', 'code_128', 'code_39', 'qr_code', 'upc_a', 'upc_e'],
        });

        const loop = async () => {
          if (cancelled || !videoRef.current) return;
          try {
            const codes = await detector.detect(videoRef.current);
            if (codes && codes.length > 0 && codes[0].rawValue) {
              const found = String(codes[0].rawValue).trim();
              stopCamera();
              onScan(found);
              onClose();
              return;
            }
          } catch {
            // frame not ready
          }
          rafRef.current = requestAnimationFrame(loop);
        };
        rafRef.current = requestAnimationFrame(loop);
      } catch {
        setCamStatus('denied');
      }
    };

    startCamera();
    return () => {
      cancelled = true;
      stopCamera();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  // USB / Bluetooth keyboard-wedge global listener while open
  useEffect(() => {
    if (!isOpen) return;
    let buf = '';
    let lastTime = 0;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
        return;
      }
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      const now = Date.now();
      if (now - lastTime > 80) buf = '';
      lastTime = now;

      if (e.key === 'Enter' && buf.trim().length >= 3) {
        onScan(buf.trim());
        buf = '';
        onClose();
      } else if (e.key.length === 1) {
        buf += e.key;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose, onScan]);

  if (!isOpen) return null;

  const submitManual = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualCode.trim()) return;
    onScan(manualCode.trim());
    setManualCode('');
    onClose();
  };

  return (
    <div className="ws-scanner-overlay" onClick={onClose}>
      <div className="ws-scanner-modal" onClick={(e) => e.stopPropagation()}>
        <div className="ws-scanner-head">
          <div className="ws-scanner-title">
            <ScanBarcode size={18} color="#FF812B" />
            <span>{title}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: '#63748A' }}
          >
            <X size={18} />
          </button>
        </div>

        <div className="ws-scanner-body">
          <div className="ws-scanner-video-wrap">
            {camStatus === 'active' ? (
              <>
                <video ref={videoRef} className="ws-scanner-video" muted playsInline />
                <div className="ws-scanner-reticle" />
              </>
            ) : (
              <div style={{ textAlign: 'center', padding: '16px' }}>
                <Camera size={28} style={{ opacity: 0.65, marginBottom: '8px' }} />
                <div>
                  {camStatus === 'denied'
                    ? 'Camera permission denied. Use USB scanner or type SKU below.'
                    : camStatus === 'unsupported'
                      ? 'Camera scanner unavailable in this browser. USB scanner & manual SKU work.'
                      : 'Starting camera...'}
                </div>
              </div>
            )}
          </div>

          <form onSubmit={submitManual} style={{ display: 'flex', gap: '8px' }}>
            <input
              type="text"
              className="form-control"
              autoFocus
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              placeholder="Scan with USB scanner or type SKU / barcode..."
            />
            <button type="submit" className="btn btn-primary" style={{ padding: '0 14px', whiteSpace: 'nowrap' }}>
              Find
            </button>
          </form>

          <div className="ws-scanner-note" style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <Keyboard size={15} color="#102138" style={{ flexShrink: 0 }} />
            <span>USB/Bluetooth barcode & QR scanners work automatically (plug-and-play keyboard wedge).</span>
          </div>
        </div>
      </div>
    </div>
  );
};
