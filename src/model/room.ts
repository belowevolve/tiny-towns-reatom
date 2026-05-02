import { action, atom, urlAtom, withLocalStorage } from "@reatom/core";

import { toast } from "@/shared/ui/toast";

import { initClientListener } from "./multiplayer/client";
import { hostPeerId, isHost } from "./multiplayer/state";
import {
  broadcast,
  connectedPeers,
  connectToRoom,
  connectionStatus,
  currentRoomCode,
  disconnect,
  generateRoomCode,
  on,
  onPeerLeave,
  selfId,
  send,
  onPeerJoin,
} from "./multiplayer/transport";
import type { RoomPlayer } from "./types";
import { MAX_PLAYERS } from "./types";

export const playerName = atom("", "room.playerName").extend(
  withLocalStorage("player-name")
);
export const roomPlayers = atom<RoomPlayer[]>([], "room.players");

export { connectionStatus, currentRoomCode, selfId };

const broadcastRoomState = (): void => {
  broadcast({
    hostId: selfId,
    players: roomPlayers(),
    type: "room-state",
  });
};

const initRoomListeners = (): void => {
  on("player-info", (msg, peerId) => {
    if (!isHost()) {
      return;
    }
    const current = roomPlayers();
    if (current.length >= MAX_PLAYERS) {
      return;
    }
    if (current.some((p) => p.peerId === peerId)) {
      return;
    }

    roomPlayers.set([...current, { name: msg.name, peerId, ready: false }]);
    broadcastRoomState();
  });

  on("room-state", (msg) => {
    if (isHost()) {
      return;
    }
    roomPlayers.set(msg.players);
    hostPeerId.set(msg.hostId);
    connectionStatus.set("connected");
  });

  on("kick-player", (msg) => {
    if (msg.peerId !== selfId) {
      return;
    }
    disconnect();
    roomPlayers.set([]);
    urlAtom.go("/");
    toast("Вас удалили из комнаты", "error");
  });

  onPeerLeave((peerId) => {
    if (!isHost()) {
      return;
    }
    const current = roomPlayers();
    if (!current.some((p) => p.peerId === peerId)) {
      return;
    }
    roomPlayers.set(current.filter((p) => p.peerId !== peerId));
    broadcastRoomState();
  });
};

export const createRoom = action(() => {
  const name = playerName();
  if (!name.trim()) {
    return;
  }

  isHost.set(true);

  const code = generateRoomCode();
  connectToRoom(code);
  connectionStatus.set("connected");

  roomPlayers.set([{ name, peerId: selfId, ready: true }]);
  hostPeerId.set(selfId);

  initRoomListeners();
}, "room.createRoom");

export const joinRoom = action((code: string) => {
  const name = playerName();
  if (!name.trim() || !code.trim()) {
    return;
  }

  isHost.set(false);

  connectToRoom(code);
  roomPlayers.set([]);

  initRoomListeners();
  initClientListener();

  onPeerJoin((peerId) => {
    send({ name, type: "player-info" }, peerId);
  });
  for (const peerId of connectedPeers()) {
    send({ name, type: "player-info" }, peerId);
  }
}, "room.joinRoom");

export const kickPlayer = action((peerId: string) => {
  if (!isHost()) {
    return;
  }
  roomPlayers.set(roomPlayers().filter((p) => p.peerId !== peerId));
  broadcast({ peerId, type: "kick-player" });
  broadcastRoomState();
}, "room.kickPlayer");

export const leaveRoom = action(() => {
  disconnect();
  roomPlayers.set([]);
  isHost.set(false);
  hostPeerId.set(null);
}, "room.leaveRoom");

export const toggleReady = action(() => {
  if (isHost()) {
    roomPlayers.set(
      roomPlayers().map((p) =>
        p.peerId === selfId ? { ...p, ready: !p.ready } : p
      )
    );
    broadcastRoomState();
  }
}, "room.toggleReady");
