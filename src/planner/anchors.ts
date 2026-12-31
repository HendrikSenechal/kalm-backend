/** Another time for a fixed moment on one day. */
export interface AnchorDay {
  name: string;
  day: string;
  startTime: string;
}

/** The fixed moments of the settings, at the times they have on this day. */
export const anchorsOn = (
  anchors: { name: string; time: string }[],
  moved: AnchorDay[],
  day: string,
) =>
  anchors.map(({ name, time }) => ({
    name,
    time:
      moved.find((own) => own.day === day && own.name === name)?.startTime ??
      time,
  }));
