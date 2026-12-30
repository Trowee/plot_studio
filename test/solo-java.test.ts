import { test } from 'vitest'
import { JavaRunner, built } from './java-runner'
import { solo } from './solo'
if (built) solo(() => new JavaRunner(300))
else test.skip('Android job runner (first: gradlew compileDebugUnitTestJavaWithJavac)', () => {})
