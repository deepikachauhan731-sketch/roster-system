import { useCallback, useEffect, useState } from "react";
import { api } from "./api";

// Kisi bhi list ko backend se laata hai: rows, loading, error, reload
export function useList(path) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const reload = useCallback(async () => {
    if (!path) {
      setLoading(false);
      return;
    }
    try {
      setError("");
      setRows(await api(path));
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [path]);

  useEffect(() => {
    reload();
  }, [reload]);

  return { rows, loading, error, setError, reload };
}
