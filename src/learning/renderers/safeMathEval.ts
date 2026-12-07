// Pure recursive-descent mathematical expression evaluator.
// Zero dynamic code execution, safe NaN return on syntax or domain errors.

type Token =
  | { type: 'number'; value: number }
  | { type: 'ident'; name: string }
  | { type: 'op'; op: '+' | '-' | '*' | '/' | '^' }
  | { type: 'lparen' }
  | { type: 'rparen' }
  | { type: 'comma' }

type AstNode =
  | { kind: 'number'; value: number }
  | { kind: 'ident'; name: string }
  | { kind: 'unary'; op: '+' | '-'; arg: AstNode }
  | { kind: 'binary'; op: '+' | '-' | '*' | '/' | '^'; left: AstNode; right: AstNode }
  | { kind: 'call'; name: string; args: AstNode[] }

export type MathVars = Record<string, number | boolean>

const CONSTANTS: Record<string, number> = {
  pi: Math.PI,
  PI: Math.PI,
  e: Math.E,
  E: Math.E,
  tau: Math.PI * 2,
}

const FUNCTIONS: Record<string, (...args: number[]) => number> = {
  sin: (x) => (argsCheck(x) ? Math.sin(x) : NaN),
  cos: (x) => (argsCheck(x) ? Math.cos(x) : NaN),
  tan: (x) => (argsCheck(x) ? Math.tan(x) : NaN),
  exp: (x) => (argsCheck(x) ? Math.exp(x) : NaN),
  log: (x) => (argsCheck(x) && x > 0 ? Math.log(x) : NaN),
  ln: (x) => (argsCheck(x) && x > 0 ? Math.log(x) : NaN),
  log10: (x) => (argsCheck(x) && x > 0 ? Math.log10(x) : NaN),
  log2: (x) => (argsCheck(x) && x > 0 ? Math.log2(x) : NaN),
  sqrt: (x) => (argsCheck(x) && x >= 0 ? Math.sqrt(x) : NaN),
  abs: (x) => (argsCheck(x) ? Math.abs(x) : NaN),
  tanh: (x) => (argsCheck(x) ? Math.tanh(x) : NaN),
  sigmoid: (x) => (argsCheck(x) ? 1 / (1 + Math.exp(-x)) : NaN),
  relu: (x) => (argsCheck(x) ? (x > 0 ? x : 0) : NaN),
  floor: (x) => (argsCheck(x) ? Math.floor(x) : NaN),
  ceil: (x) => (argsCheck(x) ? Math.ceil(x) : NaN),
  round: (x) => (argsCheck(x) ? Math.round(x) : NaN),
  sign: (x) => (argsCheck(x) ? Math.sign(x) : NaN),
  max: (...args) => (args.length > 0 && args.every(argsCheck) ? Math.max(...args) : NaN),
  min: (...args) => (args.length > 0 && args.every(argsCheck) ? Math.min(...args) : NaN),
}

function argsCheck(x: number | undefined): x is number {
  return typeof x === 'number' && Number.isFinite(x)
}

function isDigit(ch: string): boolean {
  return ch >= '0' && ch <= '9'
}

function isIdentStart(ch: string): boolean {
  return (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || ch === '_'
}

function isIdentPart(ch: string): boolean {
  return isIdentStart(ch) || isDigit(ch)
}

function tokenize(input: string): Token[] | null {
  const tokens: Token[] = []
  const len = input.length
  let i = 0

  while (i < len) {
    const ch = input[i]
    if (ch === undefined) break

    if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r') {
      i += 1
      continue
    }

    if (isDigit(ch) || (ch === '.' && i + 1 < len && isDigit(input[i + 1] ?? ''))) {
      const start = i
      while (i < len && isDigit(input[i] ?? '')) i += 1
      if (input[i] === '.') {
        i += 1
        while (i < len && isDigit(input[i] ?? '')) i += 1
      }
      // Scientific notation only if e/E is followed by optional +/- and at least one digit
      if (input[i] === 'e' || input[i] === 'E') {
        let j = i + 1
        if (input[j] === '+' || input[j] === '-') j += 1
        if (j < len && isDigit(input[j] ?? '')) {
          i = j
          while (i < len && isDigit(input[i] ?? '')) i += 1
        }
      }
      const num = Number(input.slice(start, i))
      if (!Number.isFinite(num)) return null
      tokens.push({ type: 'number', value: num })
      continue
    }

    if (isIdentStart(ch)) {
      const start = i
      i += 1
      while (i < len && isIdentPart(input[i] ?? '')) i += 1
      tokens.push({ type: 'ident', name: input.slice(start, i) })
      continue
    }

    if (ch === '+' || ch === '-' || ch === '*' || ch === '/' || ch === '^') {
      tokens.push({ type: 'op', op: ch })
      i += 1
      continue
    }

    if (ch === '(') {
      tokens.push({ type: 'lparen' })
      i += 1
      continue
    }

    if (ch === ')') {
      tokens.push({ type: 'rparen' })
      i += 1
      continue
    }

    if (ch === ',') {
      tokens.push({ type: 'comma' })
      i += 1
      continue
    }

    // Unsupported character
    return null
  }

  return tokens
}

class Parser {
  private pos = 0
  private readonly tokens: Token[]

  constructor(tokens: Token[]) {
    this.tokens = tokens
  }

  private peek(): Token | undefined {
    return this.tokens[this.pos]
  }

  private consume(): Token | undefined {
    const tok = this.tokens[this.pos]
    this.pos += 1
    return tok
  }

  parse(): AstNode | null {
    if (this.tokens.length === 0) return null
    const node = this.parseAddSub()
    if (!node || this.pos !== this.tokens.length) return null
    return node
  }

  private parseAddSub(): AstNode | null {
    let left = this.parseMulDiv()
    if (!left) return null

    while (true) {
      const tok = this.peek()
      if (tok?.type === 'op' && (tok.op === '+' || tok.op === '-')) {
        this.consume()
        const right = this.parseMulDiv()
        if (!right) return null
        left = { kind: 'binary', op: tok.op, left, right }
      } else {
        break
      }
    }

    return left
  }

  private parseMulDiv(): AstNode | null {
    let left = this.parseUnary()
    if (!left) return null

    while (true) {
      const tok = this.peek()
      if (tok?.type === 'op' && (tok.op === '*' || tok.op === '/')) {
        this.consume()
        const right = this.parseUnary()
        if (!right) return null
        left = { kind: 'binary', op: tok.op, left, right }
      } else if (
        tok &&
        (tok.type === 'number' || tok.type === 'ident' || tok.type === 'lparen')
      ) {
        // Safe implicit multiplication (e.g., 2x, 2sin(x), (x+1)(x-1))
        const right = this.parsePower()
        if (!right) return null
        left = { kind: 'binary', op: '*', left, right }
      } else {
        break
      }
    }

    return left
  }

  private parseUnary(): AstNode | null {
    const tok = this.peek()
    if (tok?.type === 'op' && (tok.op === '+' || tok.op === '-')) {
      this.consume()
      const arg = this.parseUnary()
      if (!arg) return null
      return { kind: 'unary', op: tok.op, arg }
    }
    return this.parsePower()
  }

  private parsePower(): AstNode | null {
    const base = this.parsePrimary()
    if (!base) return null

    const tok = this.peek()
    if (tok?.type === 'op' && tok.op === '^') {
      this.consume()
      const exponent = this.parseUnary()
      if (!exponent) return null
      return { kind: 'binary', op: '^', left: base, right: exponent }
    }

    return base
  }

  private parsePrimary(): AstNode | null {
    const tok = this.peek()
    if (!tok) return null

    if (tok.type === 'number') {
      this.consume()
      return { kind: 'number', value: tok.value }
    }

    if (tok.type === 'ident') {
      this.consume()
      const next = this.peek()
      if (next?.type === 'lparen' && Object.prototype.hasOwnProperty.call(FUNCTIONS, tok.name)) {
        this.consume() // '('
        const args: AstNode[] = []
        if (this.peek()?.type !== 'rparen') {
          while (true) {
            const arg = this.parseAddSub()
            if (!arg) return null
            args.push(arg)
            if (this.peek()?.type === 'comma') {
              this.consume()
              continue
            }
            break
          }
        }
        if (this.peek()?.type !== 'rparen') return null
        this.consume() // ')'
        if (args.length === 0) return null
        return { kind: 'call', name: tok.name, args }
      }
      return { kind: 'ident', name: tok.name }
    }

    if (tok.type === 'lparen') {
      this.consume()
      const inner = this.parseAddSub()
      if (!inner) return null
      if (this.peek()?.type !== 'rparen') return null
      this.consume()
      return inner
    }

    return null
  }
}

function evalAst(node: AstNode, vars: MathVars): number {
  switch (node.kind) {
    case 'number':
      return node.value
    case 'ident': {
      if (Object.prototype.hasOwnProperty.call(vars, node.name)) {
        const raw = vars[node.name]
        if (typeof raw === 'boolean') return raw ? 1 : 0
        if (typeof raw === 'number' && Number.isFinite(raw)) return raw
        return NaN
      }
      if (Object.prototype.hasOwnProperty.call(CONSTANTS, node.name)) {
        return CONSTANTS[node.name] ?? NaN
      }
      return NaN
    }
    case 'unary': {
      const val = evalAst(node.arg, vars)
      if (!Number.isFinite(val)) return NaN
      return node.op === '-' ? -val : val
    }
    case 'binary': {
      const left = evalAst(node.left, vars)
      const right = evalAst(node.right, vars)
      if (!Number.isFinite(left) || !Number.isFinite(right)) return NaN
      switch (node.op) {
        case '+':
          return left + right
        case '-':
          return left - right
        case '*':
          return left * right
        case '/': {
          if (right === 0) return NaN
          const res = left / right
          return Number.isFinite(res) ? res : NaN
        }
        case '^': {
          const res = Math.pow(left, right)
          return Number.isFinite(res) ? res : NaN
        }
      }
    }
    case 'call': {
      const fn = FUNCTIONS[node.name]
      if (!fn) return NaN
      const evaluated = node.args.map((arg) => evalAst(arg, vars))
      if (evaluated.some((v) => !Number.isFinite(v))) return NaN
      const res = fn(...evaluated)
      return Number.isFinite(res) ? res : NaN
    }
  }
}

/**
 * Compile a math expression once for repeated evaluation (curves, surfaces, grids).
 * Returns a safe evaluator function that always returns a finite number or NaN.
 */
export function compileMathExpr(expr: string): (vars?: MathVars) => number {
  if (typeof expr !== 'string' || expr.trim().length === 0) {
    return () => NaN
  }
  const tokens = tokenize(expr)
  if (!tokens) return () => NaN
  const ast = new Parser(tokens).parse()
  if (!ast) return () => NaN
  return (vars: MathVars = {}) => {
    try {
      const result = evalAst(ast, vars)
      return Number.isFinite(result) ? result : NaN
    } catch {
      return NaN
    }
  }
}

/**
 * Safely evaluate a mathematical expression string with optional variable bindings.
 * Never throws; returns NaN on syntax errors, unknown symbols, or division by zero.
 */
export function safeMathEval(expr: string, vars: MathVars = {}): number {
  return compileMathExpr(expr)(vars)
}
