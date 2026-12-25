import { useCountUp } from '../lib/hooks';

export const CountUp = ({ to }: { to: number }) => <>{useCountUp(to)}</>;
