import { test } from 'vitest'
import { flow } from './flow'
import { JavaRunner, built } from './java-runner'
if (built) flow('station', () => new JavaRunner())
else test.skip('Android job runner (first: gradlew compileDebugUnitTestJavaWithJavac)', () => {})
