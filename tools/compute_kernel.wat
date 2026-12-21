;; MEYDEN Compute — portable integer mask blend (source for the embedded WASM).
(module
  (memory (export "memory") 1)
  (func (export "blend") (param $src i32) (param $edited i32) (param $mask i32)
        (param $out i32) (param $pixels i32)
    (local $i i32) (local $alpha i32)
    (block $done
      (loop $next
        (br_if $done (i32.ge_u (local.get $i) (i32.shl (local.get $pixels) (i32.const 2))))
        (local.set $alpha (i32.load8_u (i32.add (local.get $mask) (i32.shr_u (local.get $i) (i32.const 2)))))
        (i32.store8
          (i32.add (local.get $out) (local.get $i))
          (i32.div_u
            (i32.add
              (i32.add
                (i32.mul (i32.load8_u (i32.add (local.get $src) (local.get $i))) (i32.sub (i32.const 255) (local.get $alpha)))
                (i32.mul (i32.load8_u (i32.add (local.get $edited) (local.get $i))) (local.get $alpha)))
              (i32.const 127))
            (i32.const 255)))
        (local.set $i (i32.add (local.get $i) (i32.const 1)))
        (br $next)))))
