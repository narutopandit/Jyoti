import { useCallback, useEffect, useState } from 'react';
import { fetchDashboardData } from '../lib/api.js';

const initialState = {
  summary: null,
  transactions: [],
  isLoading: true,
  error: null,
};

export default function useDashboardData() {
  const [state, setState] = useState(initialState);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let isActive = true;

    setState((previous) => ({ ...previous, isLoading: true, error: null }));

    fetchDashboardData(controller.signal)
      .then(({ summary, transactions }) => {
        if (!isActive) {
          return;
        }

        setState({ summary, transactions, isLoading: false, error: null });
      })
      .catch((error) => {
        if (!isActive || error.name === 'AbortError') {
          return;
        }

        setState((previous) => ({ ...previous, isLoading: false, error }));
      });

    return () => {
      isActive = false;
      controller.abort();
    };
  }, [reloadKey]);

  const retry = useCallback(() => {
    setReloadKey((key) => key + 1);
  }, []);

  return { ...state, retry };
}
