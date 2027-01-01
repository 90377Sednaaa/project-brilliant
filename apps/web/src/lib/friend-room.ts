import { Capacitor } from '@capacitor/core';
import type { Color, PromotionPiece } from '@project-brilliant/chess-core';
import type Peer from 'peerjs';
import type { DataConnection } from 'peerjs';

const PUBLIC_WEB_ORIGIN = 'https://project-brilliant-chess.web.app';

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ROOM_PREFIX = 'pb-chess-';
const CODE_LENGTH = 6;
const CONNECT_TIMEOUT_MS = 18_000;

export type FriendWireMessage =
  | { type: 'hello'; username: string }
  | {
      type: 'start';
      hostColor: Color;
      timeControlId: string;
      whiteName: string;
      blackName: string;
      fen: string;
    }
  | {
      type: 'move';
      from: string;
      to: string;
      promotion?: PromotionPiece;
      uci: string;
      san: string;
      whiteMs: number;
      blackMs: number;
      ply: number;
    }
  | { type: 'draw-offer' }
  | { type: 'draw-accept' }
  | { type: 'draw-decline' }
  | { type: 'resign' }
  | { type: 'timeout'; loser: Color }
  | { type: 'rematch-request' }
  | { type: 'rematch-accept'; hostColor: Color; whiteName: string; blackName: string }
  | { type: 'ping' }
  | { type: 'pong' };

export type RoomRole = 'host' | 'guest';

export interface FriendRoomCallbacks {
  onStatus: (status: 'connecting' | 'waiting' | 'connected' | 'disconnected' | 'error', detail?: string) => void;
  onMessage: (msg: FriendWireMessage) => void;
}

export function generateRoomCode(): string {
  const bytes = new Uint8Array(CODE_LENGTH);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < CODE_LENGTH; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  let code = '';
  for (let i = 0; i < CODE_LENGTH; i++) {
    code += ROOM_CODE_ALPHABET[bytes[i]! % ROOM_CODE_ALPHABET.length];
  }
  return code;
}

export function normalizeRoomCode(raw: string): string {
  const trimmed = raw.trim();
  // Accept full shareable URLs as well as raw codes
  const urlMatch = trimmed.match(/[?&]room=([a-zA-Z0-9]{4,12})/);
  const candidate = urlMatch?.[1] ?? trimmed;
  return candidate
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8);
}

export function buildRoomShareUrl(code: string): string {
  const clean = normalizeRoomCode(code);
  if (typeof window === 'undefined') return `${PUBLIC_WEB_ORIGIN}/#play?room=${clean}`;
  // Capacitor Android/iOS webviews run on https://localhost or capacitor://;
  // always generate the public hosted invite URL so friends can open it directly.
  const isNative = Capacitor.isNativePlatform();
  const origin = window.location.origin;
  const isCapacitorOrigin =
    isNative ||
    !origin ||
    origin === 'null' ||
    origin.startsWith('capacitor://') ||
    origin.startsWith('file://');
  if (isCapacitorOrigin) {
    return `${PUBLIC_WEB_ORIGIN}/#play?room=${clean}`;
  }
  const pathname = window.location.pathname && window.location.pathname !== '/' ? window.location.pathname : '/';
  return `${origin}${pathname}#play?room=${clean}`;
}

export function readRoomCodeFromLocation(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const searchParams = new URLSearchParams(window.location.search);
    const fromSearch = searchParams.get('room');
    if (fromSearch) {
      const clean = normalizeRoomCode(fromSearch);
      if (clean.length >= 4) return clean;
    }
    const hash = window.location.hash;
    const qIdx = hash.indexOf('?');
    if (qIdx >= 0) {
      const hashParams = new URLSearchParams(hash.slice(qIdx + 1));
      const fromHash = hashParams.get('room');
      if (fromHash) {
        const clean = normalizeRoomCode(fromHash);
        if (clean.length >= 4) return clean;
      }
    }
  } catch {
    // ignore malformed URLs
  }
  return null;
}

export function clearRoomCodeFromUrl(): void {
  if (typeof window === 'undefined') return;
  try {
    const cleanHash = window.location.hash.replace(/\?room=[^&]+&?/, '?').replace(/\?$/, '').replace(/&$/, '');
    const url = new URL(window.location.href);
    url.searchParams.delete('room');
    url.hash = cleanHash || '#play';
    window.history.replaceState(null, '', url.toString());
  } catch {
    // ignore history errors
  }
}

export class FriendRoomClient {
  readonly role: RoomRole;
  private code = '';
  private peer: Peer | null = null;
  private conn: DataConnection | null = null;
  private destroyed = false;
  private connectTimer: number | null = null;
  private heartbeatTimer: number | null = null;
  private readonly callbacks: FriendRoomCallbacks;

  constructor(role: RoomRole, callbacks: FriendRoomCallbacks) {
    this.role = role;
    this.callbacks = callbacks;
  }

  get roomCode(): string {
    return this.code;
  }

  get isOpen(): boolean {
    return Boolean(this.conn && this.conn.open && !this.destroyed);
  }

  private clearTimers(): void {
    if (this.connectTimer !== null) {
      window.clearTimeout(this.connectTimer);
      this.connectTimer = null;
    }
    if (this.heartbeatTimer !== null) {
      window.clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private startHeartbeat(): void {
    if (this.heartbeatTimer !== null) window.clearInterval(this.heartbeatTimer);
    this.heartbeatTimer = window.setInterval(() => {
      if (this.conn?.open && !this.destroyed) {
        this.send({ type: 'ping' });
      }
    }, 10_000);
  }

  private bindConnection(conn: DataConnection): void {
    // Only allow one active guest in a 1v1 room
    if (this.conn && this.conn.open && this.conn !== conn) {
      try {
        conn.close();
      } catch {
        // ignore
      }
      return;
    }
    this.conn = conn;

    conn.on('open', () => {
      if (this.destroyed) return;
      if (this.connectTimer !== null) {
        window.clearTimeout(this.connectTimer);
        this.connectTimer = null;
      }
      this.startHeartbeat();
      this.callbacks.onStatus('connected');
    });

    conn.on('data', (raw) => {
      if (this.destroyed) return;
      if (!raw || typeof raw !== 'object') return;
      const msg = raw as FriendWireMessage;
      if (msg.type === 'ping') {
        this.send({ type: 'pong' });
        return;
      }
      if (msg.type === 'pong') return;
      this.callbacks.onMessage(msg);
    });

    conn.on('close', () => {
      if (this.destroyed) return;
      this.clearTimers();
      this.callbacks.onStatus('disconnected', 'Your friend left the game.');
    });

    conn.on('error', () => {
      if (this.destroyed) return;
      this.clearTimers();
      this.callbacks.onStatus('error', 'Connection lost — check your network and try again.');
    });
  }

  async hostRoom(preferredCode?: string, attempt = 0): Promise<string> {
    if (this.destroyed) return '';
    const { Peer: PeerCtor } = await import('peerjs');
    const code = preferredCode && attempt === 0 ? normalizeRoomCode(preferredCode) : generateRoomCode();
    this.code = code;
    this.callbacks.onStatus('connecting', 'Creating room…');

    return new Promise<string>((resolve, reject) => {
      const peer = new PeerCtor(`${ROOM_PREFIX}${code}`, { debug: 0 });
      this.peer = peer;
      let settled = false;

      peer.on('open', () => {
        if (this.destroyed) {
          peer.destroy();
          return;
        }
        settled = true;
        this.callbacks.onStatus('waiting', code);
        resolve(code);
      });

      peer.on('connection', (conn) => {
        if (this.destroyed) {
          try {
            conn.close();
          } catch {
            // ignore
          }
          return;
        }
        this.bindConnection(conn);
      });

      peer.on('error', (err) => {
        if (this.destroyed) return;
        const type = (err as { type?: string }).type ?? '';
        if (type === 'unavailable-id' && attempt < 3) {
          try {
            peer.destroy();
          } catch {
            // ignore
          }
          this.hostRoom(undefined, attempt + 1).then(resolve, reject);
          return;
        }
        const msg =
          type === 'network' || type === 'server-error' || type === 'socket-error'
            ? 'Could not reach room signaling. Check your internet connection.'
            : err.message || 'Could not create room.';
        this.callbacks.onStatus('error', msg);
        if (!settled) {
          settled = true;
          reject(new Error(msg));
        }
      });
    });
  }

  async joinRoom(rawCode: string): Promise<void> {
    if (this.destroyed) return;
    const code = normalizeRoomCode(rawCode);
    if (code.length < 4) {
      const msg = 'Enter a valid room code (for example BR7K2P).';
      this.callbacks.onStatus('error', msg);
      throw new Error(msg);
    }
    this.code = code;
    this.callbacks.onStatus('connecting', `Joining room ${code}…`);

    const { Peer: PeerCtor } = await import('peerjs');
    const peer = new PeerCtor({ debug: 0 });
    this.peer = peer;

    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const fail = (message: string) => {
        this.clearTimers();
        this.callbacks.onStatus('error', message);
        if (!settled) {
          settled = true;
          reject(new Error(message));
        }
      };

      this.connectTimer = window.setTimeout(() => {
        fail('Direct connection timed out — one network may block peer-to-peer games.');
      }, CONNECT_TIMEOUT_MS);

      peer.on('open', () => {
        if (this.destroyed) {
          peer.destroy();
          return;
        }
        const conn = peer.connect(`${ROOM_PREFIX}${code}`, { reliable: true });
        this.bindConnection(conn);
        conn.on('open', () => {
          if (!settled) {
            settled = true;
            resolve();
          }
        });
      });

      peer.on('error', (err) => {
        if (this.destroyed) return;
        const type = (err as { type?: string }).type ?? '';
        if (type === 'peer-unavailable') {
          fail(`Room ${code} was not found. Ask your friend to double-check the code or keep the lobby open.`);
          return;
        }
        if (type === 'network' || type === 'server-error' || type === 'socket-error') {
          fail('Could not reach room signaling. Check your internet connection.');
          return;
        }
        fail(err.message || 'Could not join room.');
      });
    });
  }

  send(msg: FriendWireMessage): void {
    if (!this.conn || !this.conn.open || this.destroyed) return;
    try {
      this.conn.send(msg);
    } catch {
      // ignore transient send errors; close/error events handle UI
    }
  }

  destroy(): void {
    this.destroyed = true;
    this.clearTimers();
    try {
      this.conn?.close();
    } catch {
      // ignore
    }
    this.conn = null;
    try {
      this.peer?.destroy();
    } catch {
      // ignore
    }
    this.peer = null;
  }
}
