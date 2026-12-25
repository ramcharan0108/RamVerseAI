import { useEffect, useState } from 'react';
import { formatIstDateLong, formatIstTime } from '../lib/time';

export function useClock() {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  return {
    now,
    timeLabel: formatIstTime(now),
    dateLabel: formatIstDateLong(now),
    timezone: 'Asia/Kolkata',
  };
}
