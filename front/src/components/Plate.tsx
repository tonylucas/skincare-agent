import { Children, Fragment, type ReactNode } from "react";
import { View } from "react-native";

type PlateProps = { children?: ReactNode; className?: string };

/** The mockup's .plate: a rounded surface whose items are split by hairlines. */
export function Plate({ children, className = "" }: PlateProps) {
  const items = Children.toArray(children);
  return (
    <View className={`shrink-0 overflow-hidden rounded-[18px] bg-surface ${className}`}>
      {items.map((item, i) => (
        <Fragment key={i}>
          {i > 0 ? <View className="h-px bg-line" /> : null}
          {item}
        </Fragment>
      ))}
    </View>
  );
}
