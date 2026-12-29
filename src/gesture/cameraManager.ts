export interface CameraStatus {
  active: boolean;
  error: string | null;
  deviceLabel: string;
}

export class CameraManager {
  private stream: MediaStream | null = null;
  private videoElement: HTMLVideoElement | null = null;

  async start(videoEl: HTMLVideoElement): Promise<CameraStatus> {
    this.stop();
    this.videoElement = videoEl;

    if (!navigator.mediaDevices?.getUserMedia) {
      return {
        active: false,
        error: 'Browser tidak mendukung WebRTC getUserMedia.',
        deviceLabel: '',
      };
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: 'user',
          width: { ideal: 640 },
          height: { ideal: 480 },
          frameRate: { ideal: 30, max: 60 },
        },
      });

      this.stream = stream;
      videoEl.srcObject = stream;
      videoEl.playsInline = true;
      videoEl.muted = true;

      await new Promise<void>((resolve, reject) => {
        const onLoaded = () => {
          videoEl.removeEventListener('loadedmetadata', onLoaded);
          resolve();
        };
        const onError = () => {
          videoEl.removeEventListener('error', onError);
          reject(new Error('Gagal memuat video stream webcam.'));
        };
        if (videoEl.readyState >= 1) {
          resolve();
        } else {
          videoEl.addEventListener('loadedmetadata', onLoaded, { once: true });
          videoEl.addEventListener('error', onError, { once: true });
        }
      });

      await videoEl.play();
      const track = stream.getVideoTracks()[0];
      return {
        active: true,
        error: null,
        deviceLabel: track?.label || 'Webcam Default',
      };
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Izin kamera ditolak atau kamera tidak tersedia.';
      return {
        active: false,
        error: message,
        deviceLabel: '',
      };
    }
  }

  stop(): void {
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }
    if (this.videoElement) {
      this.videoElement.srcObject = null;
      this.videoElement = null;
    }
  }

  isActive(): boolean {
    return this.stream !== null;
  }
}
