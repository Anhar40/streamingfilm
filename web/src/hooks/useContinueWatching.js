import { useEffect, useState } from 'react'
import { getProgressEntries, subscribeProgress } from '../utils/progress'

export function useContinueWatching() {
  const [entries, setEntries] = useState(() => getProgressEntries())

  useEffect(() => subscribeProgress(() => setEntries(getProgressEntries())), [])

  return entries
}

export default useContinueWatching
