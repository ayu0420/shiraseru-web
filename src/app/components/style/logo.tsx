import Image from 'next/image'

export default function Logo() {
  return (
    <div className="relative w-full h-10">
  <Image
    src="/~shiraseru/logo.png"
    alt="Logo"
    fill
    className="object-contain"
  />
</div>
  )
}