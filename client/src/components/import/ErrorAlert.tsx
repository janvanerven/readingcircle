import { Alert } from '@/components/ui';

export function ErrorAlert({ message }: { message: string }) {
  return <Alert>{message}</Alert>;
}
