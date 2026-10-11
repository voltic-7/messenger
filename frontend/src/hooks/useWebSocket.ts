import { useState, useEffect, useCallback } from 'react';
import { wsClient } from '../services/websocket';
import { WsEventType } from '../types';

export function useWebSocket() {
  const [isConnected, setIsConnected] = useState<boolean>(wsClient.getIsConnected());

  useEffect(() => {
    const unsub = wsClient.onConnectionChange((connected) => {
      setIsConnected(connected);
    });
    return unsub;
  }, []);

  const sendEvent = useCallback(<T>(type: WsEventType, payload: T) => {
    wsClient.send(type, payload);
  }, []);

  const subscribe = useCallback(<T>(type: WsEventType, handler: (data: T) => void) => {
    return wsClient.on<T>(type, handler);
  }, []);

  return {
    isConnected,
    sendEvent,
    subscribe,
  };
}
