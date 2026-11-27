import {
  WsEventPacket,
  WsEventType,
} from '../types';
import { createLogger } from '../utils/logger';

const log = createLogger('WS');

type EventHandler<T = unknown> = (data: T) => void;

class WebSocketClient {
  private socket: WebSocket | null = null;
  private listeners: Map<WsEventType, Set<EventHandler<any>>> = new Map();
  private connectionListeners: Set<(connected: boolean) => void> = new Set();
  private reconnectAttempts = 0;
  private reconnectTimeout: number | null = null;
  private pingInterval: number | null = null;
  private isConnected = false;
  private isAuthenticated = false;
  private token: string | null = null;
  private messageQueue: WsEventPacket[] = [];

  constructor() {
    this.listeners = new Map();
  }

  private getWsUrl(): string {
    const envWsUrl = import.meta.env.VITE_WS_URL?.trim();
    if (envWsUrl) {
      return envWsUrl;
    }
    const loc = window.location;
    const protocol = loc.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${protocol}//${loc.host}/ws`;
  }

  connect(token?: string) {
    if (token && token !== this.token) {
      this.token = token;
      this.isAuthenticated = false;
      if (this.socket) {
        const prev = this.socket;
        this.socket = null;
        try {
          prev.close();
        } catch {}
      }
    } else if (token) {
      this.token = token;
    }

    if (!this.token) {
      return;
    }

    if (this.socket && (this.socket.readyState === WebSocket.OPEN || this.socket.readyState === WebSocket.CONNECTING)) {
      if (!this.isAuthenticated && this.socket.readyState === WebSocket.OPEN) {
        this.rawSend({
          type: 'auth',
          payload: { token: this.token },
          timestamp: new Date().toISOString(),
        });
      }
      return;
    }

    if (this.reconnectTimeout) {
      clearTimeout(this.reconnectTimeout);
      this.reconnectTimeout = null;
    }

    try {
      const ws = new WebSocket(this.getWsUrl());
      this.socket = ws;
      let handledClose = false;

      const onSocketDisconnect = () => {
        if (handledClose || this.socket !== ws) {
          return;
        }
        handledClose = true;
        this.socket = null;
        this.handleDisconnect();
      };

      ws.onopen = () => {
        if (this.socket !== ws) return;
        this.isConnected = true;
        this.reconnectAttempts = 0;
        this.startHeartbeat();

        if (this.token) {
          this.rawSend({
            type: 'auth',
            payload: { token: this.token },
            timestamp: new Date().toISOString(),
          });
        }
      };

      ws.onmessage = (event) => {
        if (this.socket !== ws) return;
        try {
          const packet: WsEventPacket = JSON.parse(event.data);
          if (packet.type === 'auth_ack') {
            this.isAuthenticated = true;
            this.notifyConnection(true);
            this.flushQueue();
          }
          this.emit(packet.type, packet.payload);
        } catch (err) {
          log.error('Failed to parse packet:', err);
        }
      };

      ws.onclose = onSocketDisconnect;
      ws.onerror = () => {
        try {
          ws.close();
        } catch {}
        onSocketDisconnect();
      };
    } catch {
      this.handleDisconnect();
    }
  }

  private handleDisconnect() {
    this.isConnected = false;
    this.isAuthenticated = false;
    this.stopHeartbeat();
    this.notifyConnection(false);

    if (!this.token) {
      return;
    }

    this.reconnectAttempts++;
    const delay = Math.min(1000 * Math.pow(2, Math.min(this.reconnectAttempts, 5)), 10000);
    if (this.reconnectTimeout) clearTimeout(this.reconnectTimeout);
    this.reconnectTimeout = window.setTimeout(() => {
      this.connect();
    }, delay);
  }

  private startHeartbeat() {
    this.stopHeartbeat();
    this.pingInterval = window.setInterval(() => {
      if (this.socket && this.socket.readyState === WebSocket.OPEN) {
        this.send('ping', {});
      }
    }, 25000);
  }

  private stopHeartbeat() {
    if (this.pingInterval) {
      clearInterval(this.pingInterval);
      this.pingInterval = null;
    }
  }

  private flushQueue() {
    while (this.messageQueue.length > 0 && this.isReady()) {
      const packet = this.messageQueue.shift();
      if (packet) {
        this.rawSend(packet);
      }
    }
  }

  private rawSend(packet: WsEventPacket) {
    const isControlPacket = packet.type === 'auth' || packet.type === 'ping' || packet.type === 'pong';
    if (this.socket && this.socket.readyState === WebSocket.OPEN && (isControlPacket || this.isAuthenticated)) {
      this.socket.send(JSON.stringify(packet));
    } else if (!isControlPacket) {
      this.messageQueue.push(packet);
    }
  }

  send<T>(type: WsEventType, payload: T) {
    const packet: WsEventPacket<T> = {
      type,
      payload,
      timestamp: new Date().toISOString(),
    };
    this.rawSend(packet);
  }

  on<T = unknown>(type: WsEventType, handler: EventHandler<T>): () => void {
    if (!this.listeners.has(type)) {
      this.listeners.set(type, new Set());
    }
    this.listeners.get(type)!.add(handler);
    return () => this.off(type, handler);
  }

  off<T = unknown>(type: WsEventType, handler: EventHandler<T>) {
    const handlers = this.listeners.get(type);
    if (handlers) {
      handlers.delete(handler);
    }
  }

  private emit<T = unknown>(type: WsEventType, data: T) {
    const handlers = this.listeners.get(type);
    if (handlers) {
      handlers.forEach((h) => h(data));
    }
  }

  onConnectionChange(handler: (connected: boolean) => void): () => void {
    this.connectionListeners.add(handler);
    handler(this.isConnected);
    return () => this.connectionListeners.delete(handler);
  }

  private notifyConnection(connected: boolean) {
    this.connectionListeners.forEach((h) => h(connected));
  }

  disconnect() {
    this.token = null;
    this.stopHeartbeat();
    if (this.reconnectTimeout) {
      clearTimeout(this.reconnectTimeout);
      this.reconnectTimeout = null;
    }
    const prev = this.socket;
    this.socket = null;
    if (prev) {
      try {
        prev.close();
      } catch {}
    }
    this.isConnected = false;
    this.isAuthenticated = false;
    this.messageQueue = [];
    this.notifyConnection(false);
  }

  getIsConnected() {
    return this.isConnected;
  }

  getIsAuthenticated() {
    return this.isAuthenticated;
  }

  isReady() {
    return this.isConnected && this.isAuthenticated && this.socket?.readyState === WebSocket.OPEN;
  }
}

export const wsClient = new WebSocketClient();
