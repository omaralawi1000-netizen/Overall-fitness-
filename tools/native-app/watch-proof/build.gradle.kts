plugins { id("com.android.application") version "9.2.1" apply false }

// Build output stays out of the repo, on the big drive.
allprojects { layout.buildDirectory.set(file("D:/aven2-build/watch-proof/${project.name}")) }
