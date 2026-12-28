import { useEffect, useRef, useState } from "react";

export function Capture({
  kind,
  locked,
  onBusy,
}: {
  kind: "audio" | "video";
  locked: boolean;
  onBusy: (v: boolean) => void;
}) {
  const input = useRef<HTMLInputElement>(null),
    live = useRef<HTMLVideoElement>(null);
  const active = useRef<MediaRecorder | null>(null);
  const [recording, setRecording] = useState(false),
    [message, setMessage] = useState("");
  const mime = kind + "/webm";
  const name = kind === "video" ? "video" : "voice note";
  const [preview, setPreview] = useState("");
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );
  useEffect(
    () => () => {
      const r = active.current;
      if (r) {
        r.onstop = null;
        r.stream.getTracks().forEach((t) => t.stop());
      }
    },
    [],
  );
  async function record() {
    if (recording) {
      if (active.current?.state === "recording") active.current.stop();
      return;
    }
    let stream: MediaStream | undefined;
    onBusy(true);
    setMessage("");
    try {
      if (!window.MediaRecorder || !MediaRecorder.isTypeSupported(mime))
        throw Error();
      stream = await navigator.mediaDevices.getUserMedia({
        audio: kind === "audio",
        video:
          kind === "video" ? { facingMode: { ideal: "environment" } } : false,
      });
      if (!input.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const r = new MediaRecorder(stream, {
        mimeType: mime,
        videoBitsPerSecond: 1400000,
      });
      active.current = r;
      const chunks: Blob[] = [];
      let size = 0;
      r.ondataavailable = (e) => {
        if (!e.data.size) return;
        if (!size) setMessage("Recording " + name + "…");
        chunks.push(e.data);
        size += e.data.size;
        if (size > 11000000 && r.state === "recording") r.stop();
      };
      const timer = setTimeout(() => {
        if (r.state === "recording") r.stop();
      }, 30000);
      r.onstop = () => {
        clearTimeout(timer);
        r.stream.getTracks().forEach((t) => t.stop());
        active.current = null;
        setRecording(false);
        onBusy(false);
        if (!input.current || !size || size > 12582912) {
          setMessage(
            !size
              ? "Nothing was captured. Wait for recording to start before stopping."
              : "Recording too large. Try a shorter recording.",
          );
          return;
        }
        const file = new File(chunks, [kind, "webm"].join("."), { type: mime });
        const list = new DataTransfer();
        list.items.add(file);
        input.current.files = list.files;
        setPreview(URL.createObjectURL(file));
        setMessage("Recorded locally. Review before sending.");
      };
      if (live.current) live.current.srcObject = stream;
      r.start(500);
      setMessage("Starting " + name + "…");
      setRecording(true);
    } catch {
      stream?.getTracks().forEach((t) => t.stop());
      onBusy(false);
      setMessage("Capture unavailable. Check permissions or select a file.");
    }
  }
  return (
    <div>
      <label>
        Optional {name}
        <input
          name="file"
          type="file"
          ref={input}
          disabled={recording}
          accept={
            kind === "audio" ? "audio/wav,audio/webm" : "video/mp4,video/webm"
          }
          onChange={(e) => {
            const f = e.target.files?.[0];
            setPreview(f ? URL.createObjectURL(f) : "");
            setMessage("");
          }}
        />
      </label>
      <button
        className="button"
        type="button"
        disabled={locked && !recording}
        onClick={record}
      >
        {recording ? "Stop recording" : "Record " + name + " (30 s max)"}
      </button>
      {kind === "video" && (
        <video hidden={!recording} muted playsInline autoPlay ref={live} />
      )}
      {!recording && preview && (
        <div>
          {kind === "video" ? (
            <video controls src={preview} />
          ) : (
            <audio controls src={preview} />
          )}
          <button
            className="button"
            type="button"
            onClick={() => {
              if (input.current) input.current.value = "";
              setPreview("");
              setMessage("");
            }}
          >
            Remove {name}
          </button>
        </div>
      )}
      <small role="status">{message}</small>
    </div>
  );
}
