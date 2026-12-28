Pod::Spec.new do |s|
  s.name           = 'AppIcon'
  s.version        = '1.0.0'
  s.summary        = 'Changes the app icon'
  s.description    = 'Changes the app icon on the home screen'
  s.author         = 'RBSX'
  s.homepage       = 'https://github.com/shaxuzb/nasiyadaftarapp'
  s.platforms      = { :ios => '15.1' }
  s.source         = { :git => '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.source_files = '**/*.swift'
end
