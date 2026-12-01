'use client'

import * as React from 'react'
import { toast } from 'sonner'
import { leaveApi, ApiError, type LeaveReasonDto, type LeaveReasonInput } from '@/lib/leave-api'

function message(err: unknown): string {
  if (err instanceof ApiError) {
    const first = Object.values(err.fieldErrors ?? {}).flat()[0]
    return first ?? err.message
  }
  return 'Hitilafu isiyotarajiwa — je, seva inaendesha?'
}

/**
 * HR-managed statutory reasons per leave type. `all` includes inactive reasons
 * (the server only honours it for policy editors).
 */
export function useLeaveReasons({ all = false }: { all?: boolean } = {}) {
  const [reasons, setReasons] = React.useState<LeaveReasonDto[]>([])

  const reload = React.useCallback(async () => {
    try {
      const res = await leaveApi.leave.reasons(all)
      setReasons(res.data)
    } catch (err) {
      toast.error(message(err))
    }
  }, [all])

  React.useEffect(() => {
    void reload()
  }, [reload])

  const run = React.useCallback(
    async (action: () => Promise<unknown>, success: string): Promise<boolean> => {
      try {
        await action()
      } catch (err) {
        toast.error(message(err))
        return false
      }
      toast.success(success)
      await reload()
      return true
    },
    [reload],
  )

  const reasonsFor = React.useCallback(
    (leaveTypeId: string) => reasons.filter((r) => r.leave_type_id === leaveTypeId),
    [reasons],
  )

  return {
    reasons,
    reasonsFor,
    reload,
    createReason: (input: LeaveReasonInput) => run(() => leaveApi.leave.storeReason(input), 'Sababu imeongezwa.'),
    updateReason: (id: number, patch: Partial<Omit<LeaveReasonInput, 'leave_type_id'>>) =>
      run(() => leaveApi.leave.updateReason(id, patch), 'Sababu imesasishwa.'),
    deleteReason: (id: number) => run(() => leaveApi.leave.destroyReason(id), 'Sababu imefutwa.'),
  }
}
