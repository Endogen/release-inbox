Pod::Spec.new do |s|
  s.name = 'InboxNavigation'
  s.version = '1.0.0'
  s.summary = 'Native folder navigation for Releases'
  s.homepage = 'https://github.com/Endogen/release-inbox'
  s.author = 'Endogen'
  s.source = { git: 'https://github.com/Endogen/release-inbox.git' }
  s.ios.deployment_target = '16.4'
  s.swift_version = '5.9'
  s.static_framework = true
  s.source_files = '*.swift'
  s.dependency 'ExpoModulesCore'
end
