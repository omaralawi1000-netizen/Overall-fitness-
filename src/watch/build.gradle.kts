plugins { id("com.android.application") version "9.2.1" apply false }

// Build output stays out of the repo: on the PC's big drive, elsewhere in the temporary folder.
val out = System.getenv("AVEN_WATCH_OUT") ?: if (File.separatorChar == '\\') "D:/aven2-build/watch" else "/tmp/aven-watch"
allprojects { layout.buildDirectory.set(file("$out/${project.name}")) }
