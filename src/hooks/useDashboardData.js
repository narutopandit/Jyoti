import { useCallback, useEffect, useState } from 'react';
import { fetchDashboardData, getSnapshotData } from '../lib/api.js';

const initialState = {
  summary: null,
  transactions: [],
  isLoading: true,
  error: null,
  isUsingSnapshot: false,
  snapshotAsOf: null,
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

        setState({
          summary,
          transactions,
          isLoading: false,
          error: null,
          isUsingSnapshot: false,
          snapshotAsOf: null,
        });
      })
      .catch((error) => {
        if (!isActive || error.name === 'AbortError') {
          return;
        }

        // The API is unreachable: show the bundled snapshot rather than an empty screen.
        try {
          const snapshot = getSnapshotData();

          setState({
            summary: snapshot.summary,
            transactions: snapshot.transactions,
            isLoading: false,
            error: null,
            isUsingSnapshot: true,
            snapshotAsOf: snapshot.snapshotAsOf,
          });
        } catch {
          setState((previous) => ({ ...previous, isLoading: false, error }));
        }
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
