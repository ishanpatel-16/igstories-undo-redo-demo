Pod::Spec.new do |s|
  s.name         = "IGMediaCache"
  s.version      = "1.0.0"
  s.summary      = "Native story media cache TurboModule (NSURLCache-backed prefetcher + tray persistence)."
  s.homepage     = "https://example.invalid/igdemo"
  s.license      = "MIT"
  s.author       = "demo"
  s.platforms    = { :ios => "15.1" }
  s.source       = { :path => "." }
  s.source_files = "*.{h,m,mm}"
  s.frameworks   = "PhotosUI", "UniformTypeIdentifiers"
  install_modules_dependencies(s)
end
