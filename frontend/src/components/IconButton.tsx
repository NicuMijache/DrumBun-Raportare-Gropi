import { motion, type HTMLMotionProps } from 'motion/react'

type Props = Omit<HTMLMotionProps<'button'>, 'aria-label'> & { label: string }

/** Buton doar cu iconiță: 44×44 px (zona minimă de atingere) și aria-label obligatoriu. */
export function IconButton({ label, className = '', children, ...rest }: Props) {
  return (
    <motion.button
      type="button"
      aria-label={label}
      title={label}
      whileTap={{ scale: 0.92 }}
      className={`grid size-11 place-items-center rounded-full text-(--text) transition-colors hover:bg-(--hover-wash) ${className}`}
      {...rest}
    >
      {children}
    </motion.button>
  )
}
