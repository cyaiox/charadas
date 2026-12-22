const RETRY_MS = 1500;

async function post(path, body) {
  const response = await fetch(`api/rooms${path}`, { method: "POST", body: JSON.stringify(body) }).catch(() => {
    throw new Error("offline");
  });
  if (response.status === 204) return undefined;
  const answer = await response.json().catch(() => ({ error: "unknown" }));
  if (!response.ok) throw new Error(answer.error);
  return answer;
}

export const createRoom = (name) => post("", { name });
export const joinRoom = (code, name) => post(`/${encodeURIComponent(code)}/players`, { name });
export const act = ({ code, token }, action) => post(`/${code}/actions`, { token, ...action });

/** Tells whether the seat still exists; without a connection it assumes so. */
export const seatExists = ({ code, token }) =>
  fetch(`api/rooms/${code}?token=${token}`).then(
    ({ status }) => status !== 404,
    () => true,
  );

/** Follows a room until the signal aborts, reconnecting whenever the phone drops off. */
export function followRoom(seat, { signal, onView, onOffline, onGone }) {
  let events;
  const connect = () => {
    if (signal.aborted) return;
    events?.close();
    events = new EventSource(`api/rooms/${seat.code}/events?token=${seat.token}`);
    events.onmessage = ({ data }) => onView(JSON.parse(data));
    events.onerror = async ({ target }) => {
      if (signal.aborted) return;
      onOffline();
      if (target.readyState !== EventSource.CLOSED) return;
      if (await seatExists(seat)) setTimeout(connect, RETRY_MS);
      else if (!signal.aborted) onGone();
    };
  };
  const onVisible = () => document.visibilityState === "visible" && connect();
  document.addEventListener("visibilitychange", onVisible, { signal });
  signal.addEventListener("abort", () => events.close());
  connect();
}
